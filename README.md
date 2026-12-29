# Video Subtitles Studio (Electron + TypeScript + React)

Aplicación de escritorio para:

1. Seleccionar un video
2. Ejecutar `whisper` local para transcribir
3. Generar subtítulos `.ass`
4. Personalizar fuente/estilo ASS (incluyendo Google Fonts)
5. Generar video final con subtítulos burn-in

## Requisitos

- Node.js 18+
- `whisper` instalado localmente y disponible en PATH
- `ffmpeg` instalado localmente y disponible en PATH

Ejemplo de instalación de Whisper (Linux):

```bash
pip install -U openai-whisper
```

## Instalación

```bash
npm install
npm start
```

`npm start` ejecuta build de TypeScript/React y luego abre Electron.

## Flujo en la app

- Elige el video y carpeta de salida.
- Si ya tienes subtítulos `.ass`, cárgalos en `ASS existente (opcional, salta Whisper)`.
- Ajusta modelo/idioma de Whisper.
- Si no tienes Internet, configura `Carpeta modelos Whisper` para usar modelos ya descargados.
- Configura estilo ASS.
- Si activas `Descargar ZIP desde Google Fonts`, la app intentará bajar la familia desde `https://fonts.google.com/download?family=...` y usarla en el burn-in.
- Ejecuta `Generar subtítulos y quemar video`.

## Notas técnicas

- Se usa un directorio temporal para archivos intermedios (`.srt`, `.ass`).
- Si cargas un `.ass` existente, se usa directamente y no se ejecuta Whisper.
- El video final se genera como `NOMBRE.subtitulado.mp4`.
- Si una fuente de Google Fonts no expone `.ttf/.otf` en el ZIP, el proceso fallará con mensaje de error.
- La app muestra la llamada exacta `[whisper-cmd] ...` para debug manual.

## Estructura

- `src/main.ts`: ventana Electron e IPC
- `src/preload.ts`: bridge seguro para renderer
- `src/renderer.tsx`: UI React y envío de configuración
- `src/videoPipeline.ts`: ejecución de whisper/ffmpeg y estilizado ASS
- `src/contracts.ts`: tipos compartidos entre procesos
- `src/index.html`, `src/styles.css`: shell y estilos del renderer
- `dist/`: salida compilada (generada en build)
