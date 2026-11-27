// URL da API: local em desenvolvimento, Render em produção.
const API_BASE_URL = (['localhost', '127.0.0.1', ''].includes(window.location.hostname))
    ? 'http://localhost:8000'
    : 'https://f1-racing-data.onrender.com';
