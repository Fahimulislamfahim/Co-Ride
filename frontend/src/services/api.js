import axios from 'axios';

const API = axios.create({
  baseURL: 'http://localhost:5000/api',
});

API.interceptors.request.use((req) => {
  const token = localStorage.getItem('token');
  if (token) {
    req.headers.Authorization = `Bearer ${token}`;
  }
  return req;
});

// An expired or deleted session cannot recover, so sign out and start again.
API.interceptors.response.use(undefined, (error) => {
  const isSignIn = ['/auth/login', '/auth/register'].includes(error.config?.url);
  if (error.response?.status === 401 && !isSignIn && localStorage.getItem('token')) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.reload();
  }
  return Promise.reject(error);
});

export default API;