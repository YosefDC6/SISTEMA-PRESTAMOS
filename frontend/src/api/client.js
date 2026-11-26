import axios from 'axios';

const client = axios.create({
  baseURL: '/api',
  timeout: 15000,
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  (res) => res,
  async (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('userRole');
      const isStudentRoute = window.location.pathname.startsWith('/student');
      window.location.href = isStudentRoute ? '/student/login' : '/login';
    }
    // En descargas (responseType: 'blob') el error también llega como Blob
    let data = err.response?.data;
    if (data instanceof Blob) {
      try { data = JSON.parse(await data.text()); } catch { data = null; }
    }
    if (!err.response) return Promise.reject({ error: 'No hay conexión con el servidor.' });
    return Promise.reject(data || { error: 'Error de conexión.' });
  }
);

export default client;
