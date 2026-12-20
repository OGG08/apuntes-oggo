# Apuntes a Audio 🎧

Aplicación web gratuita, sin servidores y lista para **GitHub Pages** que permite subir uno o varios apuntes (`.txt`, `.md`, `.pdf`, `.docx`) o pegarlos manualmente y escucharlos como audio directamente en el navegador.

## Funcionalidades

- **Múltiples archivos y drag & drop**: `.txt`, `.md`, `.pdf` (mediante `pdf.js`) y `.docx` (mediante `mammoth.js`), procesados 100% en tu dispositivo.
- **Pegado manual**: añade apuntes copiando y pegando texto.
- **Gestión de apuntes**: reordena (↑/↓), elimina y consulta el recuento de palabras y duración estimada.
- **Limpieza opcional de Markdown**: elimina `#`, `**`, enlaces y bloques de código para una lectura natural.
- **Reproductor completo**: reproducir, pausar/reanudar, detener, párrafo anterior/siguiente, salto haciendo clic en cualquier párrafo, selector de voz (prioriza español), control de velocidad (`0.5x`–`2.0x`), control de tono y barra de progreso.
- **Fragmentación segura**: divide los párrafos largos en trozos cortos para evitar el corte automático de `SpeechSynthesis` en navegadores basados en Chromium.
- **Descarga opcional de audio (`.webm`)**: botón para grabar el audio de la pestaña usando `getDisplayMedia` + `MediaRecorder` sin servidor ni APIs de pago (recomendado en Chrome o Edge de escritorio).
- **Tema oscuro / claro** persistente en `localStorage`.

> Nota: si un PDF está escaneado como imagen sin capa de texto, no podrá leerse sin OCR previo.

## Uso local

Como utiliza módulos ES6, ábrela mediante un servidor local sencillo:

```powershell
cd apuntes-a-audio
python -m http.server 8080
```

Luego entra en `http://localhost:8080`.

## Publicar en GitHub Pages

1. Crea un repositorio vacío en GitHub (por ejemplo, `apuntes-a-audio`).
2. Vincula y sube este proyecto:

```powershell
git remote add origin https://github.com/TU_USUARIO/apuntes-a-audio.git
git push -u origin main
```

3. En GitHub, ve a **Settings → Pages → Build and deployment → Source** y selecciona **GitHub Actions**.
   El workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publicará la web automáticamente en `https://TU_USUARIO.github.io/apuntes-a-audio/`.
