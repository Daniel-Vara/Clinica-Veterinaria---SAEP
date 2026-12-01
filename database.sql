CREATE DATABASE IF NOT EXISTS petlove_clinic
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE petlove_clinic;

CREATE TABLE IF NOT EXISTS tutor (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nome VARCHAR(120) NOT NULL,
    cpf_cifrado VARBINARY(64) NOT NULL,
    cpf_iv BINARY(12) NOT NULL,
    cpf_tag BINARY(16) NOT NULL,
    cpf_final CHAR(2) NOT NULL,
    cpf_hash BINARY(32) NULL,
    email VARCHAR(150) NOT NULL,
    telefone VARCHAR(20) NULL,
    endereco VARCHAR(180) NULL,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_tutor_email (email),
    UNIQUE KEY uk_tutor_cpf_hash (cpf_hash)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pet (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    especie VARCHAR(40) NOT NULL,
    raca VARCHAR(100) NULL,
    data_nascimento DATE NULL,
    tutor_id INT UNSIGNED NOT NULL,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_pet_tutor (tutor_id),
    CONSTRAINT fk_pet_tutor
        FOREIGN KEY (tutor_id) REFERENCES tutor(id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS usuario (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nome VARCHAR(120) NOT NULL,
    email VARCHAR(150) NOT NULL,
    senha_salt BINARY(16) NOT NULL,
    senha_hash CHAR(64) NOT NULL,
    perfil ENUM('admin', 'usuario', 'pet') NOT NULL DEFAULT 'usuario',
    pet_id INT UNSIGNED NULL,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_usuario_email (email),
    UNIQUE KEY uk_usuario_pet (pet_id),
    CONSTRAINT fk_usuario_pet
        FOREIGN KEY (pet_id) REFERENCES pet(id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS agendamento (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    pet_id INT UNSIGNED NOT NULL,
    data_agendamento DATE NOT NULL,
    horario TIME NOT NULL,
    motivo VARCHAR(180) NOT NULL,
    status ENUM('Agendado', 'Concluído', 'Cancelado') NOT NULL DEFAULT 'Agendado',
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_agendamento_data_horario (data_agendamento, horario),
    KEY idx_agendamento_pet (pet_id),
    CONSTRAINT fk_agendamento_pet
        FOREIGN KEY (pet_id) REFERENCES pet(id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

DROP PROCEDURE IF EXISTS petlove_migrar_esquema;
DELIMITER $$
CREATE PROCEDURE petlove_migrar_esquema()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND table_name = 'tutor'
          AND column_name = 'cpf_hash'
    ) THEN
        ALTER TABLE tutor ADD COLUMN cpf_hash BINARY(32) NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE()
          AND table_name = 'tutor'
          AND index_name = 'uk_tutor_cpf_hash'
    ) THEN
        ALTER TABLE tutor ADD UNIQUE KEY uk_tutor_cpf_hash (cpf_hash);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND table_name = 'usuario'
          AND column_name = 'perfil'
    ) THEN
        ALTER TABLE usuario
            ADD COLUMN perfil ENUM('admin', 'usuario', 'pet') NOT NULL DEFAULT 'usuario';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND table_name = 'usuario'
          AND column_name = 'pet_id'
    ) THEN
        ALTER TABLE usuario ADD COLUMN pet_id INT UNSIGNED NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE()
          AND table_name = 'usuario'
          AND index_name = 'uk_usuario_pet'
    ) THEN
        ALTER TABLE usuario ADD UNIQUE KEY uk_usuario_pet (pet_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = DATABASE()
          AND table_name = 'usuario'
          AND constraint_name = 'fk_usuario_pet'
          AND constraint_type = 'FOREIGN KEY'
    ) THEN
        ALTER TABLE usuario
            ADD CONSTRAINT fk_usuario_pet FOREIGN KEY (pet_id) REFERENCES pet(id)
                ON UPDATE CASCADE ON DELETE CASCADE;
    END IF;
END$$
DELIMITER ;

CALL petlove_migrar_esquema();
DROP PROCEDURE petlove_migrar_esquema;

-- CPFs fictícios pré-cifrados com AES-256-GCM. O texto original não fica no script.
INSERT IGNORE INTO tutor (id, nome, cpf_cifrado, cpf_iv, cpf_tag, cpf_final, email, telefone, endereco) VALUES
(1, 'Mariana Costa', UNHEX('8f186098efa72f2605d026'), UNHEX('000000000000000000000001'), UNHEX('3a5cb3d7beb5e812e61931dc04be12c6'), '01', 'mariana@example.com', '(11) 90000-0001', 'Rua das Flores, 10'),
(2, 'Rafael Oliveira', UNHEX('9ed3bd8c9cd8fb2e6f9120'), UNHEX('000000000000000000000002'), UNHEX('464f1e8805791bf0c11dd0adf18ec878'), '02', 'rafael@example.com', '(11) 90000-0002', 'Av. Central, 20'),
(3, 'Joana Santos', UNHEX('6414959c67e6682f698186'), UNHEX('000000000000000000000003'), UNHEX('b617c15f080b3a967d9464a12d3b3ccc'), '03', 'joana@example.com', '(11) 90000-0003', 'Rua do Parque, 30');

INSERT IGNORE INTO pet (id, nome, especie, raca, data_nascimento, tutor_id) VALUES
(1, 'Luna', 'Cachorro', 'Vira-lata', '2021-04-15', 1),
(2, 'Mingau', 'Gato', 'Siamês', '2020-09-02', 2),
(3, 'Pipoca', 'Coelho', 'Mini lop', '2023-01-20', 3);

INSERT IGNORE INTO usuario (id, nome, email, senha_salt, senha_hash, perfil, pet_id) VALUES
(1, 'Ana Silva', 'ana@vet.com', UNHEX('275bebc7a198913ce1a5c580bd50ba4f'), 'd308c7bfc1d70f17cf065019d301d26d4930da608c0a221e551586a2acd26a47', 'admin', NULL),
(2, 'Bruno Souza', 'bruno@vet.com', UNHEX('ea5cf0f2a6e45eb8695bf408e9ba3d85'), '89bf69d541973cd460c89dadf7d55c8f972b9ba35077891637941dc9299ace3d', 'usuario', NULL),
(3, 'Carla Lima', 'carla@vet.com', UNHEX('e8c68fb2f884134025e602a411689945'), '3eb15699531448991505104db8d6476ae6157a6453f6fe5c96334001168bc0e7', 'pet', 1);

UPDATE usuario SET perfil = 'admin', pet_id = NULL WHERE email = 'ana@vet.com';
UPDATE usuario SET perfil = 'usuario', pet_id = NULL WHERE email = 'bruno@vet.com';
UPDATE usuario AS carla
INNER JOIN pet AS luna ON luna.id = 1 AND luna.nome = 'Luna'
LEFT JOIN usuario AS outro ON outro.pet_id = luna.id AND outro.id <> carla.id
SET carla.perfil = 'pet', carla.pet_id = luna.id
WHERE carla.email = 'carla@vet.com' AND outro.id IS NULL;

INSERT IGNORE INTO agendamento (id, pet_id, data_agendamento, horario, motivo, status) VALUES
(1, 1, '2026-12-03', '09:00:00', 'Consulta de rotina', 'Agendado'),
(2, 2, '2026-12-02', '14:30:00', 'Vacinação', 'Agendado'),
(3, 3, '2026-12-05', '10:00:00', 'Avaliação geral', 'Agendado');

-- Troque a senha abaixo pela mesma informada em DB_PASSWORD no arquivo .env.
CREATE USER IF NOT EXISTS 'petlove_app'@'localhost'
    IDENTIFIED BY 'DEFINA_UMA_SENHA_FORTE';
GRANT SELECT, INSERT, UPDATE, DELETE ON petlove_clinic.* TO 'petlove_app'@'localhost';

SELECT
    a.id AS agendamento_id,
    a.data_agendamento,
    a.horario,
    a.motivo,
    p.nome AS pet_nome,
    p.especie,
    p.raca,
    p.data_nascimento,
    t.nome AS tutor_nome,
    t.email,
    t.telefone,
    t.endereco
FROM agendamento AS a
INNER JOIN pet AS p ON p.id = a.pet_id
INNER JOIN tutor AS t ON t.id = p.tutor_id
ORDER BY a.data_agendamento, a.horario;
