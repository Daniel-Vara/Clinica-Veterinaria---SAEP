(function () {
    'use strict';

    const app = document.getElementById('app');
    let user = null;
    let searchTerm = '';

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
            return {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            }[character];
        });
    }

    async function api(url, options) {
        const settings = options || {};
        const response = await fetch(url, {
            method: settings.method || 'GET',
            credentials: 'same-origin',
            headers: settings.body ? { 'Content-Type': 'application/json' } : {},
            body: settings.body ? JSON.stringify(settings.body) : undefined
        });
        const result = await response.json();
        if (!response.ok) {
            if (response.status === 401 && url !== '/api/login') {
                user = null;
                renderLogin(result.error);
            }
            throw new Error(result.error || 'Não foi possível concluir a operação.');
        }
        return result;
    }

    function message(messageText, success) {
        const slot = app.querySelector('.message-slot');
        if (slot) {
            slot.innerHTML = `<p class="notice ${success ? 'notice-success' : ''}" role="status">${escapeHtml(messageText)}</p>`;
        } else {
            app.insertAdjacentHTML('afterbegin', `<p class="notice ${success ? 'notice-success' : ''}" role="status">${escapeHtml(messageText)}</p>`);
        }
    }

    function roleName(role) {
        return { admin: 'Administrador', usuario: 'Usuário', pet: 'Perfil pet' }[role] || 'Usuário';
    }

    function header(active) {
        const navigation = user.role === 'admin'
            ? `<button class="${active === 'tutors' ? 'active' : ''}" data-action="tutors" type="button">Tutores</button>
               <button class="${active === 'pets' ? 'active' : ''}" data-action="pets" type="button">Pets</button>
               <button class="${active === 'appointments' ? 'active' : ''}" data-action="appointments" type="button">Agendamentos</button>`
            : user.role === 'usuario'
                ? `<button class="${active === 'tutors' ? 'active' : ''}" data-action="tutors" type="button">Tutores</button>
                   <button class="${active === 'pets' ? 'active' : ''}" data-action="pets" type="button">Pets</button>
                   <button class="${active === 'schedule' ? 'active' : ''}" data-action="new-appointment" type="button">Agendar</button>`
                : `<button class="${active === 'appointments' ? 'active' : ''}" data-action="appointments" type="button">Minhas consultas</button>`;
        return `
            <header class="topbar">
                <a class="brand" href="#" data-action="home">petLove</a>
                <nav aria-label="Menu principal">${navigation}</nav>
                <div class="account"><span>${escapeHtml(user.name)} · ${roleName(user.role)}</span><button class="button" data-action="logout" type="button">Sair</button></div>
            </header>`;
    }

    function renderLogin(error) {
        app.className = 'container login-page';
        app.innerHTML = `
            <section class="login-card">
                <h1>petLove</h1>
                <p>Gestão da clínica veterinária</p>
                ${error ? `<p class="notice" role="alert">${escapeHtml(error)}</p>` : ''}
                <form id="login-form" class="form">
                    <label for="email">E-mail</label>
                    <input id="email" name="email" type="email" autocomplete="username" required>
                    <label for="password">Senha</label>
                    <input id="password" name="password" type="password" autocomplete="current-password" required>
                    <button class="button primary" type="submit">Entrar</button>
                </form>
                <details>
                    <summary>Acessos de demonstração</summary>
                    <p>Ana — admin: ana@vet.com / 123456</p>
                    <p>Bruno — usuário: bruno@vet.com / 123456</p>
                    <p>Carla — perfil pet (Luna): carla@vet.com / 123456</p>
                </details>
            </section>`;
    }

    function renderHome(notice) {
        const actions = user.role === 'admin'
            ? `<button class="button primary" data-action="tutors" type="button">Tutores</button>
               <button class="button primary" data-action="pets" type="button">Pets</button>
               <button class="button primary" data-action="appointments" type="button">Agendamentos</button>`
            : user.role === 'usuario'
                ? `<button class="button primary" data-action="tutors" type="button">Ver tutores</button>
                   <button class="button primary" data-action="pets" type="button">Pets</button>
                   <button class="button primary" data-action="new-appointment" type="button">Agendar consulta</button>`
                : `<button class="button primary" data-action="appointments" type="button">Ver consultas de ${escapeHtml(user.petName)}</button>`;
        app.className = 'container';
        app.innerHTML = `
            ${header('home')}
            <section class="panel home-panel">
                <h1>Olá, ${escapeHtml(user.name)}</h1>
                <p>${roleName(user.role)} · escolha uma opção para continuar.</p>
                <div class="message-slot">${notice ? `<p class="notice notice-success" role="status">${escapeHtml(notice)}</p>` : ''}</div>
                <div class="home-actions">${actions}</div>
            </section>`;
    }

    async function renderTutors(term, notice) {
        searchTerm = term == null ? searchTerm : term;
        const tutors = await api(`/api/tutors?search=${encodeURIComponent(searchTerm)}`);
        const canManage = user.role === 'admin';
        app.className = 'container';
        app.innerHTML = `
            ${header('tutors')}
            <div class="page-title"><div><h1>Tutores</h1><p>${canManage ? 'Consulte e atualize os cadastros.' : 'Consulta somente para visualização.'}</p></div>${canManage ? '<button class="button primary" data-action="new-tutor" type="button">Novo tutor</button>' : ''}</div>
            <section class="panel">
                <div class="message-slot">${notice ? `<p class="notice notice-success" role="status">${escapeHtml(notice)}</p>` : ''}</div>
                <form id="search-form" class="search-form">
                    <label class="sr-only" for="tutor-search">Buscar tutor</label>
                    <input id="tutor-search" name="term" type="search" value="${escapeHtml(searchTerm)}" placeholder="Nome, e-mail, telefone ou endereço">
                    <button class="button" type="submit">Buscar</button>
                </form>
                <div class="table-wrap"><table>
                    <thead><tr><th>Nome</th><th>CPF</th><th>E-mail</th><th>Telefone</th>${canManage ? '<th>Ação</th>' : ''}</tr></thead>
                    <tbody>${tutors.length ? tutors.map(function (tutor) {
                        return `<tr><td>${escapeHtml(tutor.name)}</td><td>${escapeHtml(tutor.cpfMasked)}</td><td>${escapeHtml(tutor.email)}</td><td>${escapeHtml(tutor.phone || '—')}</td>${canManage ? `<td><div class="row-actions"><button class="button" data-action="edit-tutor" data-id="${tutor.id}" type="button">Editar</button><button class="button danger" data-action="delete-tutor" data-id="${tutor.id}" type="button">Excluir</button></div></td>` : ''}</tr>`;
                    }).join('') : `<tr><td class="empty" colspan="${canManage ? 5 : 4}">Nenhum tutor encontrado.</td></tr>`}</tbody>
                </table></div>
                <p class="count">${tutors.length} registro(s)</p>
            </section>`;
    }

    function renderTutorForm(tutor, notice) {
        app.className = 'container narrow';
        app.innerHTML = `
            ${header('tutors')}
            <section class="panel">
                <h1>${tutor ? 'Editar tutor' : 'Novo tutor'}</h1>
                <div class="message-slot">${notice ? `<p class="notice" role="alert">${escapeHtml(notice)}</p>` : ''}</div>
                <form id="tutor-form" class="form" data-id="${tutor ? tutor.id : ''}">
                    <label for="tutor-name">Nome</label>
                    <input id="tutor-name" name="name" maxlength="120" value="${escapeHtml(tutor ? tutor.name : '')}" required>
                    <label for="tutor-cpf">CPF</label>
                    <input id="tutor-cpf" name="cpf" inputmode="numeric" maxlength="14" placeholder="${tutor ? 'Em branco para manter o atual' : '11 dígitos'}" ${tutor ? '' : 'required'}>
                    <label for="tutor-email">E-mail</label>
                    <input id="tutor-email" name="email" type="email" maxlength="150" value="${escapeHtml(tutor ? tutor.email : '')}" required>
                    <label for="tutor-phone">Telefone</label>
                    <input id="tutor-phone" name="phone" maxlength="20" value="${escapeHtml(tutor ? tutor.phone : '')}">
                    <label for="tutor-address">Endereço</label>
                    <input id="tutor-address" name="address" maxlength="180" value="${escapeHtml(tutor ? tutor.address : '')}">
                    <div class="form-actions"><button class="button primary" type="submit">Salvar</button><button class="button" data-action="tutors" type="button">Cancelar</button></div>
                </form>
            </section>`;
    }

    async function renderPets(notice) {
        const pets = await api('/api/pets');
        const canManage = user.role === 'admin';
        app.className = 'container';
        app.innerHTML = `
            ${header('pets')}
            <div class="page-title"><div><h1>Pets</h1><p>Pets cadastrados e seus tutores.</p></div><button class="button primary" data-action="new-pet" type="button">Novo pet</button></div>
            <section class="panel"><div class="message-slot">${notice ? `<p class="notice notice-success">${escapeHtml(notice)}</p>` : ''}</div>
                <div class="table-wrap"><table>
                    <thead><tr><th>Nome</th><th>Espécie</th><th>Raça</th><th>Nascimento</th><th>Tutor</th>${canManage ? '<th>Ação</th>' : ''}</tr></thead>
                    <tbody>${pets.length ? pets.map(function (pet) {
                        return `<tr><td>${escapeHtml(pet.name)}</td><td>${escapeHtml(pet.species)}</td><td>${escapeHtml(pet.breed || '—')}</td><td>${escapeHtml(formatDate(pet.birthDate))}</td><td>${escapeHtml(pet.tutorName)}</td>${canManage ? `<td><div class="row-actions"><button class="button" data-action="edit-pet" data-id="${pet.id}" type="button">Editar</button><button class="button danger" data-action="delete-pet" data-id="${pet.id}" type="button">Excluir</button></div></td>` : ''}</tr>`;
                    }).join('') : `<tr><td class="empty" colspan="${canManage ? 6 : 5}">Nenhum pet cadastrado.</td></tr>`}</tbody>
                </table></div>
            </section>`;
    }

    async function renderPetForm(pet, notice) {
        const tutors = await api('/api/tutors?search=');
        app.className = 'container narrow';
        app.innerHTML = `
            ${header('pets')}
            <section class="panel">
                <h1>${pet ? 'Editar pet' : 'Novo pet'}</h1>
                <div class="message-slot">${notice ? `<p class="notice" role="alert">${escapeHtml(notice)}</p>` : ''}</div>
                ${tutors.length ? `<form id="pet-form" class="form" data-id="${pet ? pet.id : ''}">
                    <label for="pet-name">Nome</label><input id="pet-name" name="name" maxlength="100" value="${escapeHtml(pet ? pet.name : '')}" required>
                    <label for="pet-species">Espécie</label><select id="pet-species" name="species" required><option value="">Selecione</option>${['Cachorro', 'Gato', 'Ave', 'Coelho', 'Roedor', 'Réptil', 'Outro'].map(function (species) { return `<option value="${species}" ${pet && pet.species === species ? 'selected' : ''}>${species}</option>`; }).join('')}</select>
                    <label for="pet-breed">Raça</label><input id="pet-breed" name="breed" maxlength="100" value="${escapeHtml(pet ? pet.breed : '')}">
                    <label for="pet-birth-date">Nascimento</label><input id="pet-birth-date" name="birthDate" type="date" value="${escapeHtml(pet ? pet.birthDate : '')}">
                    <label for="pet-tutor">Tutor</label><select id="pet-tutor" name="tutorId" required><option value="">Selecione</option>${tutors.map(function (tutor) { return `<option value="${tutor.id}" ${pet && pet.tutorId === tutor.id ? 'selected' : ''}>${escapeHtml(tutor.name)}</option>`; }).join('')}</select>
                    <div class="form-actions"><button class="button primary" type="submit">Salvar</button><button class="button" data-action="pets" type="button">Cancelar</button></div>
                </form>` : '<p>Cadastre um tutor antes de adicionar um pet.</p><button class="button" data-action="tutors" type="button">Ir para tutores</button>'}
            </section>`;
    }

    async function renderAppointments(notice) {
        const appointments = await api('/api/appointments');
        const isPet = user.role === 'pet';
        const isAdmin = user.role === 'admin';
        app.className = 'container';
        app.innerHTML = `
            ${header('appointments')}
            <div class="page-title"><div><h1>${isPet ? `Consultas de ${escapeHtml(user.petName)}` : 'Agendamentos'}</h1><p>${isPet ? 'Consultas futuras e anteriores deste pet.' : 'Consultas por data, com os dados do pet e do tutor.'}</p></div>${isAdmin ? '<button class="button primary" data-action="new-appointment" type="button">Novo agendamento</button>' : ''}</div>
            <section class="panel"><div class="message-slot">${notice ? `<p class="notice notice-success">${escapeHtml(notice)}</p>` : ''}</div>
                <div class="table-wrap"><table>
                    <thead>${isPet
                ? '<tr><th>Data</th><th>Horário</th><th>Motivo</th><th>Situação</th></tr>'
                : '<tr><th>Data</th><th>Horário</th><th>Pet</th><th>Tutor</th><th>Motivo</th><th>Situação</th><th>Ação</th></tr>'}</thead>
                    <tbody>${appointments.length ? appointments.map(function (item) {
                        if (isPet) {
                            return `<tr><td>${escapeHtml(formatDate(item.date))}</td><td>${escapeHtml(item.time)}</td><td>${escapeHtml(item.reason)}</td><td>${escapeHtml(item.status)}</td></tr>`;
                        }
                        return `<tr>
                            <td>${escapeHtml(formatDate(item.date))}</td>
                            <td>${escapeHtml(item.time)}</td>
                            <td><strong>${escapeHtml(item.pet.name)}</strong><br>${escapeHtml(item.pet.species)} · ${escapeHtml(item.pet.breed || 'Raça não informada')}<br>Nascimento: ${escapeHtml(formatDate(item.pet.birthDate))}</td>
                            <td><strong>${escapeHtml(item.tutor.name)}</strong><br>${escapeHtml(item.tutor.cpfMasked)}<br>${escapeHtml(item.tutor.email)}<br>${escapeHtml(item.tutor.phone)}<br>${escapeHtml(item.tutor.address)}</td>
                            <td>${escapeHtml(item.reason)}</td>
                            <td>${escapeHtml(item.status)}</td>
                            <td><div class="row-actions"><button class="button" data-action="edit-appointment" data-id="${item.id}" type="button">Alterar data</button><button class="button danger" data-action="delete-appointment" data-id="${item.id}" type="button">Cancelar / excluir</button></div></td>
                        </tr>`;
                    }).join('') : `<tr><td class="empty" colspan="${isPet ? 4 : 7}">${isPet ? 'Nenhuma consulta encontrada para este pet.' : 'Nenhum agendamento cadastrado.'}</td></tr>`}</tbody>
                </table></div>
            </section>`;
    }

    async function renderAppointmentForm(appointment, notice) {
        const pets = await api('/api/pets');
        app.className = 'container narrow';
        app.innerHTML = `
            ${header(user.role === 'usuario' ? 'schedule' : 'appointments')}
            <section class="panel">
                <h1>${appointment ? 'Alterar data' : 'Novo agendamento'}</h1>
                <div class="message-slot">${notice ? `<p class="notice" role="alert">${escapeHtml(notice)}</p>` : ''}</div>
                ${appointment ? `<form id="appointment-date-form" class="form" data-id="${appointment.id}">
                    <label for="appointment-date">Data</label><input id="appointment-date" name="date" type="date" value="${escapeHtml(appointment.date)}" required>
                    <div class="form-actions"><button class="button primary" type="submit">Salvar</button><button class="button" data-action="appointments" type="button">Cancelar</button></div>
                </form>` : pets.length ? `<form id="appointment-form" class="form">
                    <label for="appointment-pet">Pet</label><select id="appointment-pet" name="petId" required><option value="">Selecione</option>${pets.map(function (pet) { return `<option value="${pet.id}">${escapeHtml(pet.name)} (${escapeHtml(pet.species)})</option>`; }).join('')}</select>
                    <label for="appointment-date">Data</label><input id="appointment-date" name="date" type="date" required>
                    <label for="appointment-time">Horário</label><input id="appointment-time" name="time" type="time" required>
                    <label for="appointment-reason">Motivo</label><input id="appointment-reason" name="reason" maxlength="180" required>
                    <div class="form-actions"><button class="button primary" type="submit">Salvar</button><button class="button" data-action="${user.role === 'usuario' ? 'home' : 'appointments'}" type="button">Cancelar</button></div>
                </form>` : '<p>Cadastre um pet antes de agendar uma consulta.</p><button class="button" data-action="pets" type="button">Ir para pets</button>'}
            </section>`;
    }

    function formatDate(value) {
        if (!value) return '—';
        const parts = String(value).slice(0, 10).split('-');
        return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : '—';
    }

    async function handleSubmit(event) {
        event.preventDefault();
        const form = event.target;
        try {
            if (form.id === 'login-form') {
                const result = await api('/api/login', {
                    method: 'POST',
                    body: { email: form.elements.email.value, password: form.elements.password.value }
                });
                user = result.user;
                renderHome();
            } else if (form.id === 'search-form') {
                await renderTutors(form.elements.term.value.trim());
            } else if (form.id === 'tutor-form') {
                const id = form.dataset.id;
                const body = {
                    name: form.elements.name.value,
                    cpf: form.elements.cpf.value,
                    email: form.elements.email.value,
                    phone: form.elements.phone.value,
                    address: form.elements.address.value
                };
                const result = await api(id ? `/api/tutors/${id}` : '/api/tutors', {
                    method: id ? 'PUT' : 'POST',
                    body: body
                });
                await renderTutors('', result.message);
            } else if (form.id === 'pet-form') {
                const id = form.dataset.id;
                const result = await api(id ? `/api/pets/${id}` : '/api/pets', {
                    method: id ? 'PUT' : 'POST',
                    body: {
                        name: form.elements.name.value,
                        species: form.elements.species.value,
                        breed: form.elements.breed.value,
                        birthDate: form.elements.birthDate.value,
                        tutorId: form.elements.tutorId.value
                    }
                });
                await renderPets(result.message);
            } else if (form.id === 'appointment-form') {
                const result = await api('/api/appointments', {
                    method: 'POST',
                    body: {
                        petId: form.elements.petId.value,
                        date: form.elements.date.value,
                        time: form.elements.time.value,
                        reason: form.elements.reason.value
                    }
                });
                if (user.role === 'admin') await renderAppointments(result.message);
                else renderHome(result.message);
            } else if (form.id === 'appointment-date-form') {
                const id = form.dataset.id;
                const result = await api(`/api/appointments/${id}/date`, {
                    method: 'PUT',
                    body: { date: form.elements.date.value }
                });
                await renderAppointments(result.message);
            }
        } catch (error) {
            if (form.id === 'login-form') renderLogin(error.message);
            else message(error.message, false);
        }
    }

    async function handleAction(button) {
        const action = button.dataset.action;
        try {
            if (action === 'logout') {
                await api('/api/logout', { method: 'POST' });
                user = null;
                renderLogin('Você saiu do sistema.');
            } else if (action === 'home') {
                renderHome();
            } else if (action === 'tutors') {
                searchTerm = '';
                await renderTutors('');
            } else if (action === 'new-tutor') {
                renderTutorForm(null);
            } else if (action === 'edit-tutor') {
                const tutors = await api('/api/tutors?search=');
                renderTutorForm(tutors.find(function (item) { return item.id === Number(button.dataset.id); }));
            } else if (action === 'delete-tutor') {
                if (!window.confirm('Excluir este tutor? A exclusão só será possível depois de remover os pets vinculados.')) return;
                const result = await api(`/api/tutors/${button.dataset.id}`, { method: 'DELETE' });
                await renderTutors(null, result.message);
            } else if (action === 'pets') {
                await renderPets();
            } else if (action === 'new-pet') {
                await renderPetForm(null);
            } else if (action === 'edit-pet') {
                const pets = await api('/api/pets');
                await renderPetForm(pets.find(function (item) { return item.id === Number(button.dataset.id); }));
            } else if (action === 'delete-pet') {
                if (!window.confirm('Excluir este pet? Primeiro exclua os agendamentos vinculados.')) return;
                const result = await api(`/api/pets/${button.dataset.id}`, { method: 'DELETE' });
                await renderPets(result.message);
            } else if (action === 'appointments') {
                await renderAppointments();
            } else if (action === 'new-appointment') {
                await renderAppointmentForm(null);
            } else if (action === 'edit-appointment') {
                const appointments = await api('/api/appointments');
                await renderAppointmentForm(appointments.find(function (item) { return item.id === Number(button.dataset.id); }));
            } else if (action === 'delete-appointment') {
                if (!window.confirm('Cancelar e excluir este agendamento? Essa ação não pode ser desfeita.')) return;
                const result = await api(`/api/appointments/${button.dataset.id}`, { method: 'DELETE' });
                await renderAppointments(result.message);
            }
        } catch (error) {
            message(error.message, false);
        }
    }

    app.addEventListener('submit', handleSubmit);
    app.addEventListener('click', function (event) {
        const button = event.target.closest('[data-action]');
        if (button) handleAction(button);
    });

    api('/api/me').then(function (result) {
        user = result.user;
        if (user) renderHome();
        else renderLogin();
    }).catch(function (error) {
        app.className = 'container';
        app.innerHTML = `<section class="panel"><h1>Não foi possível conectar</h1><p class="notice" role="alert">${escapeHtml(error.message)}</p><p>Inicie o servidor e confira se o MySQL está ligado.</p></section>`;
    });
}());
