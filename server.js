'use strict';

require('dotenv').config();

const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const mysql = require('mysql2/promise');

const PORT = Number(process.env.PORT || 3000);
const SESSION_DURATION = 15 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET || '';
const CPF_ENCRYPTION_KEY = process.env.CPF_ENCRYPTION_KEY || '';
const DB_HOST = process.env.DB_HOST || 'localhost';
const DB_USER = process.env.DB_USER || '';
const DB_PASSWORD = process.env.DB_PASSWORD || '';

if (!DB_USER || !DB_PASSWORD) {
    throw new Error('Configure DB_USER e DB_PASSWORD no arquivo .env.');
}
if (SESSION_SECRET.length < 32) {
    throw new Error('Configure SESSION_SECRET com pelo menos 32 caracteres no arquivo .env.');
}
if (!/^[\da-fA-F]{64}$/.test(CPF_ENCRYPTION_KEY)) {
    throw new Error('Configure CPF_ENCRYPTION_KEY com exatamente 64 caracteres hexadecimais no arquivo .env.');
}

const pool = mysql.createPool({
    host: DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: DB_USER,
    password: DB_PASSWORD,
    database: process.env.DB_NAME || 'petlove_clinic',
    allowPublicKeyRetrieval: ['localhost', '127.0.0.1', '::1'].includes(DB_HOST.toLowerCase()),
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true,
    charset: 'utf8mb4'
});

const app = express();
const encryptionKey = Buffer.from(CPF_ENCRYPTION_KEY, 'hex');
const cpfHashKey = crypto.hkdfSync(
    'sha256',
    encryptionKey,
    Buffer.from('petLove-cpf-index'),
    Buffer.from('cpf-unique-v1'),
    32
);

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.use(session({
    name: 'petlove.sid',
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
        httpOnly: true,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production',
        maxAge: SESSION_DURATION
    }
}));

app.get('/', function (req, res) {
    res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/app.js', function (req, res) {
    res.sendFile(path.join(__dirname, 'app.js'));
});
app.get('/style.css', function (req, res) {
    res.sendFile(path.join(__dirname, 'style.css'));
});

function asyncRoute(handler) {
    return function (req, res, next) {
        Promise.resolve(handler(req, res, next)).catch(next);
    };
}

function requireRole() {
    const allowedRoles = Array.from(arguments);
    return function (req, res, next) {
        if (!req.session.user) {
            return res.status(401).json({ error: 'Sua sessão expirou. Entre novamente.' });
        }
        if (!allowedRoles.includes(req.session.user.role)) {
            return res.status(403).json({ error: 'Seu perfil não tem permissão para esta ação.' });
        }
        next();
    };
}

function text(value, maximumLength) {
    if (typeof value !== 'string') return '';
    return value.trim().slice(0, maximumLength);
}

function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validTime(value) {
    return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function encryptCPF(cpf) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update(cpf, 'utf8'), cipher.final()]);
    return { ciphertext: ciphertext, iv: iv, tag: cipher.getAuthTag() };
}

function hashCPF(cpf) {
    return crypto.createHmac('sha256', cpfHashKey).update(cpf).digest();
}

function normalizePhone(phone) {
    const digits = text(phone, 20).replace(/\D/g, '');
    return digits || null;
}

async function withAdvisoryLock(name, operation) {
    const connection = await pool.getConnection();
    let acquired = false;
    try {
        const [rows] = await connection.query('SELECT GET_LOCK(?, 10) AS acquired', [name]);
        if (!rows[0] || rows[0].acquired !== 1) {
            const error = new Error('O sistema está ocupado. Tente novamente.');
            error.code = 'LOCK_WAIT_TIMEOUT';
            throw error;
        }
        acquired = true;
        return await operation(connection);
    } finally {
        try {
            if (acquired) await connection.query('SELECT RELEASE_LOCK(?)', [name]);
        } finally {
            connection.release();
        }
    }
}

async function findTutorConflict(connection, id, email, phone, cpf) {
    const [rows] = await connection.execute(
        'SELECT id, email, telefone, cpf_hash FROM tutor WHERE id <> ?',
        [id]
    );
    const cpfHash = hashCPF(cpf);
    const phoneDigits = normalizePhone(phone);
    for (const row of rows) {
        if (String(row.email).trim().toLowerCase() === email) {
            return 'Este e-mail já está cadastrado para outro tutor.';
        }
        if (phoneDigits && normalizePhone(row.telefone) === phoneDigits) {
            return 'Este telefone já está cadastrado para outro tutor.';
        }
        if (row.cpf_hash && crypto.timingSafeEqual(row.cpf_hash, cpfHash)) {
            return 'Este CPF já está cadastrado para outro tutor.';
        }
    }
    return null;
}

async function findAppointmentConflict(connection, date, time, id) {
    const [rows] = await connection.execute(
        `SELECT id FROM agendamento
         WHERE data_agendamento = ? AND horario = ? AND status = 'Agendado' AND id <> ?
         LIMIT 1`,
        [date, time, id]
    );
    return rows.length > 0;
}

function passwordMatches(password, salt, expectedHash) {
    return new Promise(function (resolve, reject) {
        crypto.pbkdf2(password, salt, 120000, 32, 'sha256', function (error, actualHash) {
            if (error) return reject(error);
            const storedHash = Buffer.from(expectedHash, 'hex');
            resolve(storedHash.length === actualHash.length && crypto.timingSafeEqual(storedHash, actualHash));
        });
    });
}

app.get('/api/me', function (req, res) {
    res.json({ user: req.session.user || null });
});

app.post('/api/login', asyncRoute(async function (req, res) {
    const email = text(req.body.email, 150).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const [users] = await pool.execute(
        `SELECT u.id, u.nome, u.email, u.senha_salt, u.senha_hash, u.perfil, u.pet_id, p.nome AS pet_nome
         FROM usuario AS u LEFT JOIN pet AS p ON p.id = u.pet_id
         WHERE u.email = ? LIMIT 1`,
        [email]
    );
    const user = users[0];
    if (!user || !(await passwordMatches(password, user.senha_salt, user.senha_hash))) {
        return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
    }
    if (user.perfil === 'pet' && !user.pet_id) {
        return res.status(403).json({ error: 'Esta conta ainda não está associada a um pet.' });
    }

    await new Promise(function (resolve, reject) {
        req.session.regenerate(function (error) {
            if (error) reject(error);
            else resolve();
        });
    });
    req.session.user = {
        id: user.id,
        name: user.nome,
        email: user.email,
        role: user.perfil,
        petId: user.pet_id,
        petName: user.pet_nome
    };
    res.json({ user: req.session.user });
}));

app.post('/api/logout', function (req, res, next) {
    req.session.destroy(function (error) {
        if (error) return next(error);
        res.clearCookie('petlove.sid', { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production' });
        res.json({ message: 'Você saiu do sistema.' });
    });
});

app.get('/api/tutors', requireRole('admin', 'usuario'), asyncRoute(async function (req, res) {
    const search = text(req.query.search, 100);
    const pattern = `%${search}%`;
    const [rows] = await pool.execute(
        `SELECT id, nome, email, telefone, endereco, cpf_final
         FROM tutor
         WHERE ? = '' OR nome LIKE ? OR email LIKE ? OR telefone LIKE ? OR endereco LIKE ?
         ORDER BY nome`,
        [search, pattern, pattern, pattern, pattern]
    );
    res.json(rows.map(function (row) {
        return {
            id: row.id,
            name: row.nome,
            email: row.email,
            phone: row.telefone || '',
            address: row.endereco || '',
            cpfMasked: `•••.•••.•••-${row.cpf_final}`
        };
    }));
}));

app.post('/api/tutors', requireRole('admin'), asyncRoute(async function (req, res) {
    const name = text(req.body.name, 120);
    const email = text(req.body.email, 150).toLowerCase();
    const cpf = text(req.body.cpf, 20).replace(/\D/g, '');
    if (!name || !/^\d{11}$/.test(cpf) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Informe nome, e-mail válido e CPF com 11 dígitos.' });
    }
    const phone = text(req.body.phone, 20) || null;
    return withAdvisoryLock('petlove:tutor-uniqueness', async function (connection) {
        const conflict = await findTutorConflict(connection, 0, email, phone, cpf);
        if (conflict) return res.status(409).json({ error: conflict });

        const encrypted = encryptCPF(cpf);
        const [result] = await connection.execute(
            `INSERT INTO tutor (nome, cpf_cifrado, cpf_iv, cpf_tag, cpf_final, cpf_hash, email, telefone, endereco)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                name, encrypted.ciphertext, encrypted.iv, encrypted.tag, cpf.slice(-2), hashCPF(cpf), email,
                phone, text(req.body.address, 180) || null
            ]
        );
        res.status(201).json({ id: result.insertId, message: 'Tutor cadastrado.' });
    });
}));

app.put('/api/tutors/:id', requireRole('admin'), asyncRoute(async function (req, res) {
    const id = Number(req.params.id);
    const name = text(req.body.name, 120);
    const email = text(req.body.email, 150).toLowerCase();
    const cpf = text(req.body.cpf, 20).replace(/\D/g, '');
    if (!Number.isSafeInteger(id) || id < 1 || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (cpf && !/^\d{11}$/.test(cpf))) {
        return res.status(400).json({ error: 'Confira os dados do tutor e tente novamente.' });
    }
    const phone = text(req.body.phone, 20) || null;
    return withAdvisoryLock('petlove:tutor-uniqueness', async function (connection) {
        const [existing] = await connection.execute('SELECT id FROM tutor WHERE id = ?', [id]);
        if (!existing.length) return res.status(404).json({ error: 'Tutor não encontrado.' });

        if (cpf) {
            const conflict = await findTutorConflict(connection, id, email, phone, cpf);
            if (conflict) return res.status(409).json({ error: conflict });
        } else {
            const [rows] = await connection.execute(
                'SELECT id, email, telefone FROM tutor WHERE id <> ?',
                [id]
            );
            const phoneDigits = normalizePhone(phone);
            const conflict = rows.some(function (row) {
                return String(row.email).trim().toLowerCase() === email
                    || (phoneDigits && normalizePhone(row.telefone) === phoneDigits);
            });
            if (conflict) {
                const emailConflict = rows.some(function (row) {
                    return String(row.email).trim().toLowerCase() === email;
                });
                return res.status(409).json({
                    error: emailConflict
                        ? 'Este e-mail já está cadastrado para outro tutor.'
                        : 'Este telefone já está cadastrado para outro tutor.'
                });
            }
        }

        if (cpf) {
            const encrypted = encryptCPF(cpf);
            await connection.execute(
                `UPDATE tutor SET nome = ?, cpf_cifrado = ?, cpf_iv = ?, cpf_tag = ?, cpf_final = ?, cpf_hash = ?,
                 email = ?, telefone = ?, endereco = ? WHERE id = ?`,
                [
                    name, encrypted.ciphertext, encrypted.iv, encrypted.tag, cpf.slice(-2), hashCPF(cpf), email,
                    phone, text(req.body.address, 180) || null, id
                ]
            );
        } else {
            await connection.execute(
                'UPDATE tutor SET nome = ?, email = ?, telefone = ?, endereco = ? WHERE id = ?',
                [name, email, phone, text(req.body.address, 180) || null, id]
            );
        }
        res.json({ message: 'Dados do tutor atualizados.' });
    });
}));

app.delete('/api/tutors/:id', requireRole('admin'), asyncRoute(async function (req, res) {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({ error: 'Tutor inválido.' });
    }
    const [pets] = await pool.execute('SELECT id FROM pet WHERE tutor_id = ? LIMIT 1', [id]);
    if (pets.length) {
        return res.status(409).json({ error: 'Exclua primeiro os pets vinculados a este tutor.' });
    }
    const [result] = await pool.execute('DELETE FROM tutor WHERE id = ?', [id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Tutor não encontrado.' });
    res.json({ message: 'Tutor excluído.' });
}));

app.get('/api/pets', requireRole('admin', 'usuario'), asyncRoute(async function (req, res) {
    const [rows] = await pool.execute(
        `SELECT p.id, p.nome, p.especie, p.raca, p.data_nascimento, p.tutor_id, t.nome AS tutor_nome
         FROM pet AS p INNER JOIN tutor AS t ON t.id = p.tutor_id ORDER BY p.nome`
    );
    res.json(rows.map(function (row) {
        return {
            id: row.id, name: row.nome, species: row.especie, breed: row.raca || '',
            birthDate: row.data_nascimento || '', tutorId: row.tutor_id, tutorName: row.tutor_nome
        };
    }));
}));

app.post('/api/pets', requireRole('admin', 'usuario'), asyncRoute(async function (req, res) {
    const name = text(req.body.name, 100);
    const species = text(req.body.species, 40);
    const tutorId = Number(req.body.tutorId);
    const birthDate = req.body.birthDate || null;
    if (!name || !species || !Number.isSafeInteger(tutorId) || tutorId < 1 || (birthDate && !validDate(birthDate))) {
        return res.status(400).json({ error: 'Informe nome, espécie, tutor e uma data válida.' });
    }
    const [result] = await pool.execute(
        'INSERT INTO pet (nome, especie, raca, data_nascimento, tutor_id) VALUES (?, ?, ?, ?, ?)',
        [name, species, text(req.body.breed, 100) || null, birthDate, tutorId]
    );
    res.status(201).json({ id: result.insertId, message: 'Pet cadastrado.' });
}));

app.put('/api/pets/:id', requireRole('admin'), asyncRoute(async function (req, res) {
    const id = Number(req.params.id);
    const tutorId = Number(req.body.tutorId);
    const birthDate = req.body.birthDate || null;
    const name = text(req.body.name, 100);
    const species = text(req.body.species, 40);
    if (!Number.isSafeInteger(id) || id < 1 || !name || !species || !Number.isSafeInteger(tutorId) || tutorId < 1 || (birthDate && !validDate(birthDate))) {
        return res.status(400).json({ error: 'Confira os dados do pet e o tutor selecionado.' });
    }
    const [existing] = await pool.execute('SELECT id FROM pet WHERE id = ?', [id]);
    if (!existing.length) return res.status(404).json({ error: 'Pet não encontrado.' });
    await pool.execute(
        'UPDATE pet SET nome = ?, especie = ?, raca = ?, data_nascimento = ?, tutor_id = ? WHERE id = ?',
        [name, species, text(req.body.breed, 100) || null, birthDate, tutorId, id]
    );
    res.json({ message: 'Dados do pet atualizados.' });
}));

app.delete('/api/pets/:id', requireRole('admin'), asyncRoute(async function (req, res) {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({ error: 'Pet inválido.' });
    }
    const [appointments] = await pool.execute('SELECT id FROM agendamento WHERE pet_id = ? LIMIT 1', [id]);
    if (appointments.length) {
        return res.status(409).json({ error: 'Exclua primeiro os agendamentos vinculados a este pet.' });
    }
    const [result] = await pool.execute('DELETE FROM pet WHERE id = ?', [id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Pet não encontrado.' });
    res.json({ message: 'Pet excluído.' });
}));

app.get('/api/appointments', requireRole('admin', 'pet'), asyncRoute(async function (req, res) {
    const isPet = req.session.user.role === 'pet';
    const sql = isPet
        ? `SELECT a.id, a.data_agendamento, a.horario, a.motivo, a.status,
                  p.id AS pet_id, p.nome AS pet_nome, p.especie, p.raca, p.data_nascimento
           FROM agendamento AS a INNER JOIN pet AS p ON p.id = a.pet_id
           WHERE a.pet_id = ?
           ORDER BY a.data_agendamento, a.horario`
        : `SELECT a.id, a.data_agendamento, a.horario, a.motivo, a.status,
                  p.id AS pet_id, p.nome AS pet_nome, p.especie, p.raca, p.data_nascimento,
                  t.id AS tutor_id, t.nome AS tutor_nome, t.email, t.telefone, t.endereco, t.cpf_final
           FROM agendamento AS a
           INNER JOIN pet AS p ON p.id = a.pet_id
           INNER JOIN tutor AS t ON t.id = p.tutor_id
           ORDER BY a.data_agendamento, a.horario`;
    const [rows] = isPet
        ? await pool.execute(sql, [req.session.user.petId])
        : await pool.execute(sql);
    res.json(rows.map(function (row) {
        return {
            id: row.id,
            date: row.data_agendamento,
            time: String(row.horario).slice(0, 5),
            reason: row.motivo,
            status: row.status,
            pet: {
                id: row.pet_id, name: row.pet_nome, species: row.especie,
                breed: row.raca || '', birthDate: row.data_nascimento || ''
            },
            tutor: isPet ? null : {
                id: row.tutor_id, name: row.tutor_nome, email: row.email,
                phone: row.telefone || '', address: row.endereco || '',
                cpfMasked: `•••.•••.•••-${row.cpf_final}`
            }
        };
    }));
}));

app.post('/api/appointments', requireRole('admin', 'usuario'), asyncRoute(async function (req, res) {
    const petId = Number(req.body.petId);
    const date = req.body.date;
    const time = req.body.time;
    const reason = text(req.body.reason, 180);
    if (!Number.isSafeInteger(petId) || petId < 1 || !validDate(date) || !validTime(time) || !reason) {
        return res.status(400).json({ error: 'Informe pet, data, horário e motivo válidos.' });
    }
    const lockName = `petlove:slot:${date}:${time}`;
    return withAdvisoryLock(lockName, async function (connection) {
        if (await findAppointmentConflict(connection, date, time, 0)) {
            return res.status(409).json({ error: 'Esse horário já foi escolhido. Selecione outra data ou horário.' });
        }
        const [result] = await connection.execute(
            'INSERT INTO agendamento (pet_id, data_agendamento, horario, motivo) VALUES (?, ?, ?, ?)',
            [petId, date, time, reason]
        );
        res.status(201).json({ id: result.insertId, message: 'Agendamento cadastrado.' });
    });
}));

app.put('/api/appointments/:id/date', requireRole('admin'), asyncRoute(async function (req, res) {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1 || !validDate(req.body.date)) {
        return res.status(400).json({ error: 'Informe uma data válida.' });
    }
    const [appointments] = await pool.execute(
        'SELECT id, horario, status FROM agendamento WHERE id = ?',
        [id]
    );
    if (!appointments.length) return res.status(404).json({ error: 'Agendamento não encontrado.' });

    const appointment = appointments[0];
    if (appointment.status !== 'Agendado') {
        await pool.execute('UPDATE agendamento SET data_agendamento = ? WHERE id = ?', [req.body.date, id]);
        return res.json({ message: 'Data do agendamento atualizada.' });
    }

    const time = String(appointment.horario).slice(0, 5);
    const lockName = `petlove:slot:${req.body.date}:${time}`;
    return withAdvisoryLock(lockName, async function (connection) {
        if (await findAppointmentConflict(connection, req.body.date, time, id)) {
            return res.status(409).json({ error: 'Esse horário já foi escolhido. Selecione outra data ou horário.' });
        }
        await connection.execute('UPDATE agendamento SET data_agendamento = ? WHERE id = ?', [req.body.date, id]);
        res.json({ message: 'Data do agendamento atualizada.' });
    });
}));

app.delete('/api/appointments/:id', requireRole('admin'), asyncRoute(async function (req, res) {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({ error: 'Agendamento inválido.' });
    }
    const [result] = await pool.execute('DELETE FROM agendamento WHERE id = ?', [id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Agendamento não encontrado.' });
    res.json({ message: 'Agendamento excluído.' });
}));

app.use('/api', function (req, res) {
    res.status(404).json({ error: 'Recurso não encontrado.' });
});

app.use(function (error, req, res, next) {
    if (res.headersSent) return next(error);
    if (error.code === 'LOCK_WAIT_TIMEOUT') {
        return res.status(503).json({ error: error.message });
    }
    if (error.code === 'ER_DUP_ENTRY') {
        const detail = String(error.message || '');
        if (detail.includes('uk_tutor_cpf_hash')) {
            return res.status(409).json({ error: 'Já existe um tutor com esse CPF.' });
        }
        if (detail.includes('uk_tutor_email')) {
            return res.status(409).json({ error: 'Já existe um tutor com esse e-mail.' });
        }
        if (detail.includes('uk_tutor_telefone')) {
            return res.status(409).json({ error: 'Já existe um tutor com esse telefone.' });
        }
        if (detail.includes('uk_agendamento_horario_ativo')) {
            return res.status(409).json({ error: 'Já existe um agendamento ativo nesse dia e horário.' });
        }
        return res.status(409).json({ error: 'Já existe um registro com esses dados.' });
    }
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).json({ error: 'Não é possível excluir: existem registros vinculados.' });
    }
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
        return res.status(400).json({ error: 'O tutor ou pet selecionado não foi encontrado.' });
    }
    console.error('Erro na requisição:', error);
    res.status(500).json({ error: 'Ocorreu um erro interno. Tente novamente.' });
});

async function start() {
    await pool.query('SELECT 1');
    const [columns] = await pool.execute(
        `SELECT COUNT(*) AS required_columns
         FROM information_schema.columns
         WHERE table_schema = DATABASE()
           AND ((table_name = 'tutor' AND column_name = 'cpf_hash')
             OR (table_name = 'usuario' AND column_name IN ('perfil', 'pet_id')))`
    );
    if (Number(columns[0].required_columns) !== 3) {
        throw new Error('Atualize o banco executando a migração descrita no README.md.');
    }
    app.listen(PORT, function () {
        console.log(`PetLove disponível em http://localhost:${PORT}`);
    });
}

start().catch(async function (error) {
    console.error('Não foi possível iniciar. Confira o MySQL e as configurações do arquivo .env.');
    console.error(error.message);
    await pool.end();
    process.exitCode = 1;
});
