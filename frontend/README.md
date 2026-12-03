# UniPulse Frontend

Node.js 20.19+ veya 22.12+ gerekir.

```bash
npm install
npm run dev     # http://localhost:5173
npm run build
```

Backend'in çalışıyor olması gerekir (bkz. kök dizindeki `api-contract.json`).
Farklı bir API adresi için `.env.example` dosyasını `.env` olarak kopyalayıp `VITE_API_URL` değerini değiştirin.
Port 5173 sabittir: backend CORS ayarı varsayılan olarak bu adrese izin verir.
