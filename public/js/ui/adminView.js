import { api } from '../api/apiClient.js';
import { $, createCell, formatDate, showApiError, showNotice } from './dom.js';
import { uiState } from './state.js';

/** Vista administrativa de gestión y borrado lógico de cuentas. */
export async function loadAdminUsers() {
  const body = $('#admin-users-body');
  if (!body) return;
  body.replaceChildren();
  const loading = document.createElement('tr');
  loading.append(createCell('Cargando usuarios…'));
  body.append(loading);
  try {
    const { users } = await api.users();
    body.replaceChildren();
    if (users.length === 0) {
      const row = document.createElement('tr');
      row.append(createCell('No hay usuarios.'));
      body.append(row);
      return;
    }
    users.forEach((user) => {
      const row = document.createElement('tr');
      row.append(createCell(user.email));
      row.append(createCell(user.role.toUpperCase(), user.role === 'admin' ? 'role-admin' : ''));
      const statusCls = user.status === 'active' ? 'status-active' : user.status === 'deleted' ? 'status-deleted' : '';
      row.append(createCell(user.status.toUpperCase(), statusCls));
      row.append(createCell(formatDate(user.createdAt)));
      const actionCell = document.createElement('td');
      if (user.status !== 'deleted' && user.id !== uiState.currentUser?.id) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button button-danger button-small';
        button.textContent = 'ELIMINAR';
        button.dataset.deleteUser = user.id;
        button.dataset.userEmail = user.email;
        actionCell.append(button);
      } else {
        actionCell.textContent = '—';
      }
      row.append(actionCell);
      body.append(row);
    });
  } catch (error) {
    body.replaceChildren();
    const row = document.createElement('tr');
    row.append(createCell('No se ha podido cargar el listado.'));
    body.append(row);
    showApiError(error);
  }
}

export function bindAdminControls() {
  $('#refresh-users')?.addEventListener('click', loadAdminUsers);
  $('#admin-users-body')?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-delete-user]');
    if (!button) return;
    if (!window.confirm(`¿Eliminar la cuenta ${button.dataset.userEmail}?`)) return;
    try {
      await api.deleteUser(button.dataset.deleteUser);
      showNotice('Cuenta eliminada.', 'success');
      await loadAdminUsers();
    } catch (error) {
      showApiError(error);
    }
  });
}
