# Skills

Colección de skills para Codex, Claude Code y Cursor. Cada skill tiene su propia carpeta dentro de [skills/](skills/).

## [ReelKit](skills/reelkit/)

Crea videos verticales de apps y juegos a partir de tus propias grabaciones. Puedes trabajar con un agente o usar la herramienta desde la terminal.

![Storyboard del ejemplo](examples/orbit.jpg)

### Prueba el ejemplo

Necesitas Git, Python 3.10 o superior, [uv](https://docs.astral.sh/uv/) y [FFmpeg](https://ffmpeg.org/download.html) con ffprobe, libx264 y AAC. La primera ejecución descarga las dependencias de Python.

```sh
git clone https://github.com/Vdymir/skills.git
cd skills
uv run reelkit doctor
uv run reelkit demo videos/orbit
uv run reelkit render videos/orbit --full
```

Abre **videos/orbit/renders/final.mp4**. El ejemplo dura seis segundos y es silencioso. En la misma carpeta encontrarás la portada, el storyboard y los subtítulos. Modifica reel.json y repite el último comando para probar otro montaje.

### Instala la skill

```sh
uv run python install.py codex
```

Para Claude Code o Cursor, sustituye codex por claude o cursor. La instalación conserva las copias existentes. Abre una sesión nueva y prueba este encargo.

> Usa $reelkit para crear un tráiler de 15 segundos con mis clips de carreras. Abre con la curva más difícil, muestra el adelantamiento y cierra con el tiempo de vuelta. Enséñame primero el storyboard.

### Crea tu video

```sh
uv run reelkit init videos/carrera --preset gameplay
```

Elige una plantilla de guion entre gameplay, launch, cinematic y tutorial. Copia tus tomas en la carpeta nueva y ajusta los nombres, títulos y duraciones en reel.json. Las tomas se recortan al centro y se silencian. Añade la voz y la música como archivos independientes.

```sh
uv run reelkit board videos/carrera
uv run reelkit render videos/carrera --full
uv run reelkit verify videos/carrera/renders/final.mp4
```

La exportación completa genera un MP4 de 1080 × 1920 a 30 fps. Cada render reemplaza el anterior. Revisa el encuadre y escucha la mezcla antes de publicar.

La [guía técnica](skills/reelkit/references/workflow.md) incluye un archivo de ejemplo y comandos de voz. Edge TTS es opcional y envía el texto a un servicio externo. Puedes usar una grabación local para mantener el guion en tu equipo.

[Licencia MIT](LICENSE). Las herramientas externas y los archivos multimedia conservan sus propias condiciones.
