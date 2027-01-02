# Skills

Colección de skills para Codex, Claude Code y Cursor. Cada skill tiene su propia carpeta dentro de [skills/](skills/).

| Skill | Qué hace |
| --- | --- |
| [ReelKit](#reelkit) | Planea y exporta videos verticales con tus grabaciones |
| [MotorKit](#motorkit) | Modela carros y motos con código para juegos |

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

## [MotorKit](skills/motorkit/)

Crea carros y motos con código, parecidos a una referencia y livianos para el teléfono.

El vehículo son unos pocos archivos de texto que [Bob](https://github.com/bndrwe/bob) convierte en sólidos en segundos. Una página de medidas decide dónde va todo, así que nadie empieza de cero: copias un ejemplo, cambias su página y ya tienes un vehículo completo con otras ruedas, otro largo y otro techo. Después un agente, o tres a la vez, reemplaza lo que le da su carácter. La skill trae las piezas listas y las herramientas alrededor:

- un estudio que pone tu referencia y tu modelo lado a lado, desde el mismo lugar y con el mismo lente;
- una forma de encontrar desde dónde se tomaron unas fotos normales, para poder medir sobre ellas;
- un comando que saca de un solo modelo cuatro niveles de detalle, cada uno dentro de su tope de triángulos;
- una revisión que encuentra piezas abiertas, piezas que cuelgan en el aire, superficies que parpadean, huecos, articulaciones que chocan y cuánto se puede inclinar una moto, con la cámara que muestra cada problema;
- un cargador para Three.js, con ruedas, dirección, suspensión y luces que se mueven y se encienden por su nombre.

Los tres vehículos de la imagen vienen incluidos. Están modelados desde cero y no llevan texturas de imagen. Un agente que nunca había usado la skill sacó el hatchback del cupé en 14 minutos.

![Un cupé, un hatchback y una roadster hechos con MotorKit](examples/motorkit.jpg)

### Prueba el ejemplo

Necesitas [Bun](https://bun.sh) y Chrome. Sin Chrome, ejecuta `bunx playwright-core install chromium`. Bob funciona en macOS, Windows y Linux de 64 bits (x86): la primera vez se descarga la versión 1.3.3 y se comprueba el archivo.

```sh
git clone https://github.com/Vdymir/skills.git
cd skills/skills/motorkit
bun install
bun run studio examples/coupe
bun run build examples/coupe
bun run measure examples/coupe
```

Abre **studio/now/sheet.jpg**. Cambia un número en examples/coupe/parts/00-layout.pipe y repite: el resto del carro lo sigue. Para comparar con tus fotos, guárdalas como side.jpg, front34.jpg y demás, y agrega `--ref tus-fotos/`. Los archivos para el juego quedan en **build/**.

### Instala la skill

```sh
uv run python install.py claude motorkit
```

Para Codex o Cursor, sustituye claude por codex o cursor. Abre una sesión nueva y prueba este encargo.

> Usa $motorkit para crear una camioneta familiar pequeña para mi juego en Three.js a partir de las fotos de mi carpeta de referencias. En el teléfono no puede pasar de 25.000 triángulos. Muéstrame la lista de diferencias antes de modelar.

Usa referencias que puedas mirar, deja fuera los logos y los nombres, y revisa los derechos que apliquen antes de publicar algo muy parecido a un vehículo real.

[Licencia MIT](LICENSE). Las herramientas externas y los archivos multimedia conservan sus propias condiciones.
