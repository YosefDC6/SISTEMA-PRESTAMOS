import client from './client';

// Solicitudes en papel (formato impreso)
export const paperAPI = {
  materials: () => client.get('/paper/materials').then(r => r.data),
  saveMaterials: (materials) => client.put('/paper/materials', { materials }).then(r => r.data),
  // data: { mode: 'active'|'historical', student_id, requester_name, requester_career, classroom,
  //         classroom_description, date, time, due_date, notes, items: [{item_id, quantity}], image }
  createLoan: (data) => client.post('/paper/loans', data, { timeout: 60000 }).then(r => r.data),
  attachImage: (loanId, image) => client.post(`/paper/loans/${loanId}/image`, { image }, { timeout: 60000 }).then(r => r.data),
  removeImage: (id) => client.delete(`/paper/loans/${id}/image`).then(r => r.data),
  /** Foto de la solicitud como URL local (la ruta pide sesión, por eso no se usa directo en <img>) */
  imageUrl: async (loanId) => {
    const r = await client.get(`/paper/loans/${loanId}/image`, { responseType: 'blob' });
    return URL.createObjectURL(r.data);
  },
};
