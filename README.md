# Trazo

Trazo es una aplicación web para proyectar una imagen sobre una superficie y calcarla desde el teléfono. Está hecha con Next.js y no requiere backend: las imágenes se procesan localmente en el navegador.

Al abrir la web, se solicita permiso para la cámara y, si lo concedes, se muestra la vista previa en directo. Al subir una imagen, se superpone de inmediato a esa vista y los controles de tamaño y opacidad también la ajustan. Pulsa **Empezar a calcar** para iniciar AR; WebXR detecta superficies y muestra la imagen en el retículo para colocarla con un toque. Desde los controles AR puedes volver a moverla o girarla; al salir de pantalla completa, la vista de cámara se reanuda.

## Funciones

- Carga imágenes JPG, PNG, GIF y WEBP de hasta 12 MB.
- Ajusta el tamaño y la opacidad de la referencia.
- Fija la imagen en una superficie detectada mediante WebXR hit-test.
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
