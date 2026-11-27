import client from './client';

// Descarga un reporte CSV y lo guarda con el nombre que manda el servidor.
async function download(path, params, fallbackName) {
  const res = await client.get(`/reports/${path}`, { params, responseType: 'blob', timeout: 60000 });
  const cd = res.headers['content-disposition'] || '';
  const name = (cd.match(/filename="([^"]+)"/) || [])[1] || fallbackName;
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const reportsAPI = {
  // Resumen completo del periodo (reporte bimestral)
  period: (params = {}) => client.get('/reports/period', { params, timeout: 60000 }).then(r => r.data),
  summary: (params = {}) => client.get('/reports/summary', { params }).then(r => r.data),
  loans: (params) => download('loans.csv', params, 'prestamos.csv'),
  items: (params) => download('items.csv', params, 'uso_articulos.csv'),
  damages: (params) => download('damages.csv', params, 'danos.csv'),
  overdue: () => download('overdue.csv', {}, 'vencidos.csv'),
};
