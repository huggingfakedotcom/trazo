# Trazo

Trazo es una aplicación web para proyectar una imagen sobre una superficie y calcarla desde el teléfono. Está hecha con Next.js y no requiere backend: las imágenes se procesan localmente en el navegador.

Primero define el ancho físico del área de dibujo; el alto se calcula según la proporción de la imagen. Al abrir la web, se solicita permiso para la cámara y, si lo concedes, se muestra la vista previa en directo. Pulsa **Empezar a calcar** para iniciar AR; WebXR detecta superficies y un toque fija la imagen en el punto de referencia elegido. Puedes bloquear ese punto o editarlo, mover la imagen en los ejes X/Y/Z en pasos de 1 cm y girarla. Al salir del modo AR, la imagen permanece en la vista previa y el botón de cámara permite encenderla o apagarla.

## Funciones

- Carga imágenes JPG, PNG, GIF y WEBP de hasta 12 MB.
- Define el ancho físico del lienzo; el tamaño se aplica a la proyección AR.
- Ajusta el tamaño y la opacidad de la referencia.
- Fija o edita el punto de referencia en una superficie detectada mediante WebXR hit-test.
- Ajusta la posición AR en los ejes X, Y y Z.
- Usa la cámara trasera con una superposición arrastrable en navegadores sin WebXR.
- Interfaz adaptable a escritorio y móvil; cámara disponible en contextos seguros (HTTPS o localhost).

La colocación espacial AR necesita un dispositivo con WebXR immersive-ar y hit-test, habitualmente un teléfono Android con Chrome y servicios ARCore. El modo de cámara alternativo mantiene la imagen sobre la vista, pero no la fija en el espacio tridimensional.

## Desarrollo

```bash
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000).

## Producción

```bash
npm run build
npm start
```

Para desplegar en Vercel, importa este repositorio en [vercel.com/new](https://vercel.com/new) y conserva la configuración de Next.js detectada automáticamente.
