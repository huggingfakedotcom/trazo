"use client";

import { type ChangeEvent, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import NextImage from "next/image";

type XRReferenceSpaceLike = object;
type XRHitTestSourceLike = object;
type XRHitLike = {
  getPose: (space: XRReferenceSpaceLike) => { transform: { matrix: Float32Array } } | null;
};
type XRViewLike = {
  projectionMatrix: Float32Array;
  transform: { inverse: { matrix: Float32Array } };
};
type XRFrameLike = {
  getViewerPose: (space: XRReferenceSpaceLike) => { views: XRViewLike[] } | null;
  getHitTestResults: (source: XRHitTestSourceLike) => XRHitLike[];
};
type XRSessionLike = {
  requestReferenceSpace: (kind: string) => Promise<XRReferenceSpaceLike>;
  requestHitTestSource: (options: { space: XRReferenceSpaceLike }) => Promise<XRHitTestSourceLike>;
  updateRenderState: (state: { baseLayer: XRWebGLLayerLike }) => void;
  requestAnimationFrame: (callback: (time: number, frame: XRFrameLike) => void) => number;
  addEventListener: (type: string, callback: (event: Event) => void, options?: { once?: boolean }) => void;
  end: () => Promise<void>;
  requestAnimationFrameId?: number;
};
type XRWebGLLayerLike = {
  framebuffer: WebGLFramebuffer;
  getViewport: (view: XRViewLike) => { x: number; y: number; width: number; height: number };
};
type XRSystemLike = {
  isSessionSupported: (mode: string) => Promise<boolean>;
  requestSession: (mode: string, options: object) => Promise<XRSessionLike>;
};
type XRWebGLContext = WebGLRenderingContext & { makeXRCompatible?: () => Promise<void> };
type XRNavi = Navigator & { xr?: XRSystemLike };
declare const XRWebGLLayer: new (session: XRSessionLike, context: WebGLRenderingContext) => XRWebGLLayerLike;

const vertexShaderSource = `
  attribute vec3 aPosition;
  attribute vec2 aTexCoord;
  uniform mat4 uMvp;
  varying vec2 vTexCoord;
  void main() {
    gl_Position = uMvp * vec4(aPosition, 1.0);
    vTexCoord = aTexCoord;
  }
`;

const fragmentShaderSource = `
  precision mediump float;
  uniform sampler2D uTexture;
  uniform float uOpacity;
  varying vec2 vTexCoord;
  void main() {
    vec4 color = texture2D(uTexture, vTexCoord);
    gl_FragColor = vec4(color.rgb, color.a * uOpacity);
  }
`;

const lineVertexSource = `
  attribute vec3 aPosition;
  uniform mat4 uMvp;
  void main() { gl_Position = uMvp * vec4(aPosition, 1.0); }
`;

const lineFragmentSource = `
  precision mediump float;
  uniform vec4 uColor;
  void main() { gl_FragColor = uColor; }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("No se pudo preparar el visor AR.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(message || "No se pudo preparar el visor AR.");
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram();
  if (!program) throw new Error("No se pudo crear el visor AR.");
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(message || "No se pudo crear el visor AR.");
  }
  return program;
}

function multiplyMatrices(a: Float32Array, b: Float32Array) {
  const output = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      output[column * 4 + row] =
        a[row] * b[column * 4] +
        a[4 + row] * b[column * 4 + 1] +
        a[8 + row] * b[column * 4 + 2] +
        a[12 + row] * b[column * 4 + 3];
    }
  }
  return output;
}

function scaledPose(pose: Float32Array, width: number, height: number, rotation = 0) {
  const model = new Float32Array(pose);
  const cosine = Math.cos(rotation);
  const sine = Math.sin(rotation);
  for (let row = 0; row < 3; row += 1) {
    const x = pose[row];
    const z = pose[8 + row];
    model[row] = (x * cosine + z * sine) * width;
    model[8 + row] = (-x * sine + z * cosine) * height;
  }
  return model;
}

function icon(name: "spark" | "image" | "camera" | "upload" | "minus" | "plus" | "rotate" | "crosshair" | "check" | "arrow") {
  const paths: Record<typeof name, ReactNode> = {
    spark: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" /><path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z" /></>,
    image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.5" /><path d="m4 17 5-4 3.2 2.5 3.3-4L21 17" /></>,
    camera: <><path d="M4 8.5h3l1.5-2h7l1.5 2h3A1.5 1.5 0 0 1 21.5 10v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18v-8A1.5 1.5 0 0 1 4 8.5Z" /><circle cx="12" cy="14" r="3.2" /></>,
    upload: <><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" /><path d="M5 14.5v3A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5v-3" /></>,
    minus: <path d="M5 12h14" />,
    plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
    rotate: <><path d="M20 7v5h-5" /><path d="M4.7 16a8 8 0 0 0 13.1 1.7L20 15.5M4 17v-5h5" /><path d="M19.3 8a8 8 0 0 0-13.1-1.7L4 8.5" /></>,
    crosshair: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2" /></>,
    check: <path d="m5 12 4.5 4.5L19 7" />,
    arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function SampleArtwork() {
  return (
    <svg className="sample-art" viewBox="0 0 400 500" role="img" aria-label="Ilustración de una planta en una maceta">
      <rect width="400" height="500" fill="#efe9dc" />
      <circle cx="304" cy="103" r="42" fill="#e2a35a" />
      <path d="M0 344c77-73 137-76 218-21s132 42 182-1v178H0Z" fill="#c6c5a5" />
      <path d="M0 390c94-65 174-40 237 3s99 16 163-8v115H0Z" fill="#a5a988" />
      <path d="M194 338c2-68 0-139-20-204m23 182c13-66 37-107 80-140m-82 104c-31-44-57-66-92-77m101 129c34-43 73-58 113-62" fill="none" stroke="#526553" strokeWidth="8" strokeLinecap="round" />
      <path d="M148 184c-37-22-75-18-103 6 16 37 52 51 98 43m96-97c7-41 36-67 77-75 7 39-9 73-47 99m-87 48c-27-43-67-61-114-51 9 44 43 70 98 72m89-35c28-38 67-51 112-37-15 41-47 62-96 61" fill="#71866e" stroke="#526553" strokeWidth="3" strokeLinejoin="round" />
      <path d="m144 338 114 0-14 120a11 11 0 0 1-11 10h-64a11 11 0 0 1-11-10Z" fill="#bd7652" />
      <path d="m136 332 130 0v19H136z" fill="#d39169" />
      <path d="M159 379c25 15 54 18 83 11M163 416c24 12 49 14 74 9" fill="none" stroke="#d99c78" strokeWidth="5" strokeLinecap="round" />
      <path d="M64 302h70m-40 25h48" stroke="#efeadf" strokeWidth="4" strokeLinecap="round" opacity=".8" />
    </svg>
  );
}

export default function Tracer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const opacityRef = useRef(0.82);
  const sizeRef = useRef(1);
  const rotationRef = useRef(0);
  const areaWidthRef = useRef(50);
  const sessionRef = useRef<XRSessionLike | null>(null);
  const hitPoseRef = useRef<Float32Array | null>(null);
  const placedPoseRef = useRef<Float32Array | null>(null);
  const anchorLockedRef = useRef(false);
  const suppressResumeRef = useRef(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState("");
  const [imageAspect, setImageAspect] = useState(4 / 5);
  const [opacity, setOpacity] = useState(82);
  const [size, setSize] = useState(100);
  const [areaWidthCm, setAreaWidthCm] = useState(50);
  const [rotation, setRotation] = useState(0);
  const [isAr, setIsAr] = useState(false);
  const [isCamera, setIsCamera] = useState(false);
  const [cameraPreviewActive, setCameraPreviewActive] = useState(false);
  const [isPlaced, setIsPlaced] = useState(false);
  const [anchorLocked, setAnchorLocked] = useState(false);
  const [xrSupported, setXrSupported] = useState(false);
  const [cameraPermission, setCameraPermission] = useState<"checking" | "granted" | "denied" | "unavailable">("checking");
  const [surfaceDetected, setSurfaceDetected] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Listo para empezar");
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragPointRef = useRef<{ x: number; y: number } | null>(null);
  const surfaceDetectedRef = useRef(false);

  useEffect(() => {
    let active = true;
    const xr = (navigator as XRNavi).xr;
    if (xr) xr.isSessionSupported("immersive-ar").then((supported) => active && setXrSupported(supported)).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const videoElement = videoRef.current;
    const permissionRequest = navigator.mediaDevices?.getUserMedia
      ? navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" } },
        })
      : Promise.reject(new Error("La cámara no está disponible en este navegador."));

    permissionRequest.then(async (stream) => {
      if (!active) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      if (!videoElement) {
        stream.getTracks().forEach((track) => track.stop());
        setCameraPermission("unavailable");
        return;
      }
      videoElement.srcObject = stream;
      try {
        await videoElement.play();
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        setCameraPermission("granted");
        setCameraPreviewActive(true);
        setStatus("Vista previa de cámara activa");
      } catch {
        stream.getTracks().forEach((track) => track.stop());
        videoElement.srcObject = null;
        if (active) {
          setCameraPermission("granted");
          setError("Permiso concedido. Pulsa Empezar a calcar para activar la cámara.");
        }
      }
    }).catch((permissionError: unknown) => {
      if (!active) return;
      setCameraPermission(
        permissionError instanceof Error && permissionError.name === "NotAllowedError"
          ? "denied"
          : "unavailable",
      );
    });

    return () => {
      active = false;
      const stream = videoElement?.srcObject;
      if (stream instanceof MediaStream) stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    opacityRef.current = opacity / 100;
  }, [opacity]);

  useEffect(() => {
    sizeRef.current = size / 100;
  }, [size]);

  useEffect(() => {
    areaWidthRef.current = areaWidthCm / 100;
  }, [areaWidthCm]);

  useEffect(() => {
    rotationRef.current = (rotation * Math.PI) / 180;
  }, [rotation]);

  const stopCamera = useCallback(() => {
    const stream = videoRef.current?.srcObject;
    if (stream instanceof MediaStream) stream.getTracks().forEach((track) => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraPreviewActive(false);
  }, []);

  const chooseImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Elige un archivo de imagen válido.");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError("La imagen debe pesar menos de 12 MB.");
      return;
    }
    const nextUrl = URL.createObjectURL(file);
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    const image = new window.Image();
    image.onload = () => {
      imageRef.current = image;
      setImageAspect(image.naturalWidth / image.naturalHeight);
      setImageUrl(nextUrl);
      setImageName(file.name);
      setError("");
      setIsPlaced(false);
      placedPoseRef.current = null;
      anchorLockedRef.current = false;
      setAnchorLocked(false);
      setRotation(0);
      setStatus("Imagen lista para proyectar");
    };
    image.onerror = () => {
      URL.revokeObjectURL(nextUrl);
      setError("No se pudo abrir esta imagen. Prueba con otro archivo.");
    };
    image.src = nextUrl;
    event.target.value = "";
  };

  useEffect(() => () => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
  }, [imageUrl]);

  const stopAr = useCallback(async () => {
    const session = sessionRef.current;
    sessionRef.current = null;
    if (session) {
      await session.end().catch(() => undefined);
      return;
    }
    setIsAr(false);
    setIsPlaced(false);
    placedPoseRef.current = null;
    anchorLockedRef.current = false;
    setAnchorLocked(false);
    hitPoseRef.current = null;
    surfaceDetectedRef.current = false;
    setSurfaceDetected(false);
    setStatus("Listo para empezar");
  }, []);

  const startFallbackCamera = useCallback(async (activate = true) => {
    if (!imageRef.current) {
      fileInputRef.current?.click();
      return;
    }
    setError("");
    const activeStream = videoRef.current?.srcObject;
    if (activeStream instanceof MediaStream && activeStream.active) {
      setCameraPreviewActive(true);
      setIsCamera(activate);
      setStatus(activate ? "Cámara lista · superposición activa" : "Vista previa de cámara activa");
      return;
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("La cámara requiere un navegador compatible y una conexión HTTPS.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraPreviewActive(true);
      setIsCamera(activate);
      setStatus("Modo cámara · superposición 2D");
    } catch (cameraError) {
      const message = cameraError instanceof Error ? cameraError.message : "Permiso denegado";
      setError(`No se pudo abrir la cámara. Comprueba los permisos del navegador (${message}).`);
    }
  }, []);

  const startAr = useCallback(async () => {
    if (!imageRef.current) {
      fileInputRef.current?.click();
      return;
    }
    const xr = (navigator as XRNavi).xr;
    if (!xr) {
      await startFallbackCamera();
      return;
    }
    setError("");
    stopCamera();
    setIsCamera(false);
    let session: XRSessionLike | null = null;
    try {
      session = await xr.requestSession("immersive-ar", {
        requiredFeatures: ["hit-test"],
        optionalFeatures: ["dom-overlay"],
        domOverlay: { root: document.getElementById("ar-controls") },
      });
      const activeSession = session;
      const canvas = canvasRef.current;
      const gl = canvas?.getContext("webgl", { alpha: true, antialias: true }) as XRWebGLContext | null | undefined;
      if (!canvas || !gl) {
        await activeSession.end();
        throw new Error("Este navegador no permite iniciar el visor WebGL.");
      }
      await gl.makeXRCompatible?.();
      const layer = new XRWebGLLayer(activeSession, gl) as unknown as XRWebGLLayerLike;
      activeSession.updateRenderState({ baseLayer: layer });
      const referenceSpace = await activeSession.requestReferenceSpace("local");
      const viewerSpace = await activeSession.requestReferenceSpace("viewer");
      const hitSource = await activeSession.requestHitTestSource({ space: viewerSpace });
      const program = createProgram(gl, vertexShaderSource, fragmentShaderSource);
      const lineProgram = createProgram(gl, lineVertexSource, lineFragmentSource);
      const texture = gl.createTexture();
      const textureBuffer = gl.createBuffer();
      const lineBuffer = gl.createBuffer();
      if (!texture || !textureBuffer || !lineBuffer) {
        await activeSession.end();
        throw new Error("No se pudo cargar la imagen en el visor AR.");
      }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 0]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imageRef.current);
      const image = imageRef.current;
      const aspect = image.naturalWidth / image.naturalHeight;
      const vertices = new Float32Array([
        -0.5, 0, -0.5, 0, 0,
        0.5, 0, -0.5, 1, 0,
        -0.5, 0, 0.5, 0, 1,
        0.5, 0, 0.5, 1, 1,
      ]);
      gl.bindBuffer(gl.ARRAY_BUFFER, textureBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      sessionRef.current = activeSession;
      hitPoseRef.current = null;
      placedPoseRef.current = null;
      anchorLockedRef.current = false;
      setAnchorLocked(false);
      surfaceDetectedRef.current = false;
      setSurfaceDetected(false);
      setIsAr(true);
      setIsCamera(false);
      setStatus("Apunta a una superficie");
      activeSession.addEventListener("end", () => {
        sessionRef.current = null;
        setIsAr(false);
        setIsPlaced(false);
        placedPoseRef.current = null;
        anchorLockedRef.current = false;
        setAnchorLocked(false);
        surfaceDetectedRef.current = false;
        setSurfaceDetected(false);
        if (!suppressResumeRef.current) {
          setStatus("Recuperando vista previa de cámara…");
          void startFallbackCamera(false);
        }
      }, { once: true });
      activeSession.addEventListener("select", () => {
        if (hitPoseRef.current && (!placedPoseRef.current || !anchorLockedRef.current)) {
          placedPoseRef.current = new Float32Array(hitPoseRef.current);
          anchorLockedRef.current = true;
          setAnchorLocked(true);
          setIsPlaced(true);
          setStatus("Imagen fijada · lista para calcar");
        }
      });

      const draw = (_time: number, frame: XRFrameLike) => {
        if (sessionRef.current !== activeSession) return;
        const pose = frame.getViewerPose(referenceSpace);
        if (!pose) {
          activeSession.requestAnimationFrame(draw);
          return;
        }
        const hit = frame.getHitTestResults(hitSource)[0];
        hitPoseRef.current = hit?.getPose(referenceSpace)?.transform.matrix ?? null;
        const detected = hitPoseRef.current !== null;
        if (surfaceDetectedRef.current !== detected) {
          surfaceDetectedRef.current = detected;
          setSurfaceDetected(detected);
          if (!placedPoseRef.current) {
            setStatus(detected ? "Superficie detectada · toca para colocar" : "Buscando una superficie…");
          }
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        for (const view of pose.views) {
          const viewport = layer.getViewport(view);
          gl.viewport(viewport.x, viewport.y, viewport.width, viewport.height);
          const viewProjection = multiplyMatrices(view.projectionMatrix, view.transform.inverse.matrix);
          const targetPose = placedPoseRef.current ?? hitPoseRef.current;
          if (targetPose) {
            const model = scaledPose(targetPose, 0.12, 0.12);
            gl.useProgram(lineProgram);
            gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
              -1, 0, 0, 1, 0, 0,
              0, 0, -1, 0, 0, 1,
            ]), gl.DYNAMIC_DRAW);
            const linePosition = gl.getAttribLocation(lineProgram, "aPosition");
            gl.enableVertexAttribArray(linePosition);
            gl.vertexAttribPointer(linePosition, 3, gl.FLOAT, false, 0, 0);
            gl.uniformMatrix4fv(gl.getUniformLocation(lineProgram, "uMvp"), false, multiplyMatrices(viewProjection, model));
            gl.uniform4f(gl.getUniformLocation(lineProgram, "uColor"), 0.35, 0.93, 0.7, 0.92);
            if (!placedPoseRef.current) gl.drawArrays(gl.LINES, 0, 4);
            if (imageRef.current) {
              const artModel = scaledPose(targetPose, areaWidthRef.current * sizeRef.current, areaWidthRef.current * sizeRef.current / aspect, rotationRef.current);
              gl.useProgram(program);
              gl.bindBuffer(gl.ARRAY_BUFFER, textureBuffer);
              const position = gl.getAttribLocation(program, "aPosition");
              const texCoord = gl.getAttribLocation(program, "aTexCoord");
              gl.enableVertexAttribArray(position);
              gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 20, 0);
              gl.enableVertexAttribArray(texCoord);
              gl.vertexAttribPointer(texCoord, 2, gl.FLOAT, false, 20, 12);
              gl.uniformMatrix4fv(gl.getUniformLocation(program, "uMvp"), false, multiplyMatrices(viewProjection, artModel));
              gl.uniform1f(gl.getUniformLocation(program, "uOpacity"), placedPoseRef.current ? opacityRef.current : Math.min(opacityRef.current, 0.7));
              gl.activeTexture(gl.TEXTURE0);
              gl.bindTexture(gl.TEXTURE_2D, texture);
              gl.uniform1i(gl.getUniformLocation(program, "uTexture"), 0);
              gl.disable(gl.DEPTH_TEST);
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
              gl.enable(gl.DEPTH_TEST);
            }
          }
        }
        activeSession.requestAnimationFrame(draw);
      };
      activeSession.requestAnimationFrame(draw);
    } catch (arError) {
      suppressResumeRef.current = true;
      await session?.end().catch(() => undefined);
      suppressResumeRef.current = false;
      const message = arError instanceof Error ? arError.message : "No se pudo iniciar la realidad aumentada.";
      setError(`${message} Se intentará abrir la cámara.`);
      await startFallbackCamera();
    }
  }, [startFallbackCamera, stopCamera]);

  const adjustAnchor = (axis: 12 | 13 | 14, amount: number) => {
    const pose = placedPoseRef.current;
    if (!pose || anchorLockedRef.current) return;
    const nextPose = new Float32Array(pose);
    nextPose[axis] += amount / 100;
    placedPoseRef.current = nextPose;
  };

  const closeCamera = useCallback(() => {
    stopCamera();
    setIsCamera(false);
    setIsPlaced(false);
    setStatus("Listo para empezar");
  }, [stopCamera]);

  const onOverlayPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (isAr) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragPointRef.current = { x: event.clientX, y: event.clientY };
    setDragging(true);
  };

  const onOverlayPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const previous = dragPointRef.current;
    if (!dragging || isAr || !previous) return;
    const deltaX = event.clientX - previous.x;
    const deltaY = event.clientY - previous.y;
    dragPointRef.current = { x: event.clientX, y: event.clientY };
    setDrag((current) => ({ x: current.x + deltaX, y: current.y + deltaY }));
  };

  const onOverlayPointerUp = () => {
    dragPointRef.current = null;
    setDragging(false);
  };

  const showCameraPreview = cameraPreviewActive || isCamera;
  const showLiveView = isAr || showCameraPreview;

  return (
    <main className="app-shell">
      <aside className="control-panel" id="ar-controls">
        <div className="brand-row">
          <a className="brand" href="#" aria-label="Trazo, inicio">
            <span className="brand-mark">{icon("spark")}</span>
            <span>trazo<span className="brand-period">.</span></span>
          </a>
          <span className="beta-pill">ESTUDIO AR</span>
        </div>

        <div className="intro-copy">
          <p className="eyebrow">DIBUJA LO QUE IMAGINAS</p>
          <h1>Tu próxima obra<br />empieza <em>aquí.</em></h1>
          <p className="intro-description">Proyecta, ajusta y calca cualquier imagen directamente sobre tu pared.</p>
        </div>

        <section className="canvas-section" aria-label="Área de dibujo">
          <div className="section-heading">
            <span className="step-number">01</span>
            <div><h2>Define el área de dibujo</h2><p>El ancho real de tu lienzo en la pared</p></div>
          </div>
          <div className="canvas-size-control">
            <div className="slider-label"><span>Ancho del área</span><strong>{areaWidthCm} cm</strong></div>
            <input aria-label="Ancho del área de dibujo en centímetros" type="range" min="10" max="120" step="1" value={areaWidthCm} onChange={(event) => setAreaWidthCm(Number(event.target.value))} style={{ "--range-progress": `${((areaWidthCm - 10) / 110) * 100}%` } as CSSProperties} />
            <small>Alto proporcional: {Math.round(areaWidthCm / imageAspect)} cm</small>
          </div>
        </section>

        <section className="upload-section" aria-label="Imagen para calcar">
          <div className="section-heading">
            <span className="step-number">02</span>
            <div><h2>Elige tu imagen</h2><p>El punto de partida de tu obra</p></div>
          </div>
          <input ref={fileInputRef} className="visually-hidden" type="file" accept="image/*" onChange={chooseImage} />
          <button className={`upload-card ${imageUrl ? "has-image" : ""}`} type="button" onClick={() => fileInputRef.current?.click()}>
            {imageUrl ? (
              <>
                <span className="upload-thumbnail"><NextImage src={imageUrl} alt="" width={100} height={100} unoptimized /></span>
                <span className="upload-copy"><strong>{imageName}</strong><small>Imagen lista para proyectar</small></span>
                <span className="replace-link">Cambiar</span>
              </>
            ) : (
              <>
                <span className="upload-icon">{icon("upload")}</span>
                <span className="upload-copy"><strong>Sube una imagen</strong><small>JPG, PNG o WEBP · hasta 12 MB</small></span>
                <span className="upload-arrow">{icon("arrow")}</span>
              </>
            )}
          </button>
        </section>

        <section className="adjust-section" aria-label="Ajustar proyección">
          <div className="section-heading">
            <span className="step-number">03</span>
            <div><h2>Ajusta tu proyección</h2><p>Siempre puedes cambiarlo después</p></div>
          </div>
          <div className="slider-control">
            <div className="slider-label"><span>Opacidad</span><strong>{opacity}%</strong></div>
            <div className="slider-row">
              <span className="slider-hint">Sutil</span>
              <input aria-label="Opacidad de la imagen" type="range" min="15" max="100" value={opacity} onChange={(event) => setOpacity(Number(event.target.value))} style={{ "--range-progress": `${((opacity - 15) / 85) * 100}%` } as CSSProperties} />
              <span className="slider-hint">Nítida</span>
            </div>
          </div>
          <div className="slider-control size-control">
            <div className="slider-label"><span>Tamaño</span><strong>{size}%</strong></div>
            <div className="slider-row">
              <button className="slider-step-button" type="button" aria-label="Reducir tamaño" onClick={() => setSize((current) => Math.max(50, current - 10))}>{icon("minus")}</button>
              <input aria-label="Tamaño de la imagen" type="range" min="50" max="180" step="5" value={size} onChange={(event) => setSize(Number(event.target.value))} style={{ "--range-progress": `${((size - 50) / 130) * 100}%` } as CSSProperties} />
              <button className="slider-step-button" type="button" aria-label="Aumentar tamaño" onClick={() => setSize((current) => Math.min(180, current + 10))}>{icon("plus")}</button>
            </div>
          </div>
        </section>

        <div className="start-area">
          {error && <p className="error-message" role="alert">{error}</p>}
          <button className="start-button" type="button" onClick={isAr ? stopAr : isCamera ? closeCamera : startAr}>
            {isAr || isCamera ? icon("crosshair") : icon("camera")}
            <span>{isAr || isCamera ? "Terminar sesión" : imageUrl ? "Empezar a calcar" : "Elige una imagen para empezar"}</span>
            {!isAr && !isCamera && <span className="button-arrow">{icon("arrow")}</span>}
          </button>
          {isAr && (
            <div className="ar-position-controls" role="group" aria-label="Controles para posicionar la imagen">
              <span className="ar-controls-label">PUNTO DE REFERENCIA · {anchorLocked ? "FIJADO" : "EDICIÓN"}</span>
              <button
                className="anchor-lock-button"
                type="button"
                disabled={!isPlaced}
                onClick={() => {
                  const nextLocked = !anchorLockedRef.current;
                  anchorLockedRef.current = nextLocked;
                  setAnchorLocked(nextLocked);
                  setStatus(nextLocked ? "Punto de referencia fijado" : "Edita la posición y fija el punto");
                }}
              >
                {icon(anchorLocked ? "check" : "crosshair")}
                <span>{anchorLocked ? "Editar punto de anclaje" : "Fijar punto de anclaje"}</span>
              </button>
              <span className="axis-label">Mover imagen · pasos de 1 cm</span>
              <div className="axis-controls">
                {([
                  ["X", 12, "izquierda", "derecha"],
                  ["Y", 13, "abajo", "arriba"],
                  ["Z", 14, "hacia la pared", "hacia ti"],
                ] as const).map(([axis, index, negative, positive]) => (
                  <div className="axis-row" key={axis}>
                    <strong>{axis}</strong>
                    <button type="button" aria-label={`Mover ${negative} en eje ${axis}`} disabled={!isPlaced || anchorLocked} onClick={() => adjustAnchor(index, -1)}>−</button>
                    <button type="button" aria-label={`Mover ${positive} en eje ${axis}`} disabled={!isPlaced || anchorLocked} onClick={() => adjustAnchor(index, 1)}>+</button>
                  </div>
                ))}
              </div>
              <div className="ar-control-buttons">
                <button type="button" onClick={() => setRotation((current) => (current + 15) % 360)}>
                  {icon("rotate")}<span>Girar 15°</span>
                </button>
                <button
                  type="button"
                  disabled={!isPlaced}
                  onClick={() => {
                    placedPoseRef.current = null;
                    anchorLockedRef.current = false;
                    setAnchorLocked(false);
                    setIsPlaced(false);
                    setStatus(surfaceDetected ? "Toca la imagen para elegir otro punto" : "Busca una superficie para colocarla");
                  }}
                >
                  {icon("crosshair")}<span>Elegir otro punto</span>
                </button>
              </div>
              <small>Giro actual: {rotation}°</small>
            </div>
          )}
          {!isAr && (
            <button className="camera-toggle-button" type="button" onClick={() => {
              if (cameraPreviewActive) {
                stopCamera();
                setIsCamera(false);
              } else {
                void startFallbackCamera(false);
              }
            }}>
              {icon("camera")}<span>{cameraPreviewActive ? "Apagar cámara" : "Encender cámara"}</span>
            </button>
          )}
          <div className="support-note" aria-live="polite">
            <span className={`support-dot ${cameraPermission === "granted" ? "permission-granted" : cameraPermission === "denied" ? "permission-denied" : ""}`} />
            <span>
              {cameraPermission === "checking" && "Solicitando permiso de cámara…"}
              {cameraPermission === "granted" && showCameraPreview && (xrSupported ? "Cámara activa · AR disponible al iniciar" : "Cámara activa · imagen lista para superponer")}
              {cameraPermission === "granted" && !showCameraPreview && "Permiso concedido · pulsa para activar la cámara"}
              {cameraPermission === "denied" && "Permite la cámara en los ajustes del navegador"}
              {cameraPermission === "unavailable" && "La cámara requiere HTTPS y un dispositivo disponible"}
            </span>
          </div>
        </div>

        <footer className="panel-footer">
          <span>Tu creatividad, en cualquier superficie.</span>
          <span className="footer-spark">{icon("spark")}</span>
        </footer>
      </aside>

      <section className={`studio ${showLiveView ? "studio-live" : ""}`} aria-label="Espacio de trabajo">
        <div className="studio-topbar">
          <div className="breadcrumbs"><span>MI ESTUDIO</span><span className="breadcrumb-divider">/</span><strong>Nuevo proyecto</strong></div>
          <div className="session-state"><span className={`state-dot ${isAr || isCamera ? "active" : ""}`} />{status}</div>
        </div>
        <div className="stage-wrap">
          <div className="stage" aria-label={isAr ? "Vista de realidad aumentada" : showCameraPreview ? "Vista previa de cámara con imagen superpuesta" : "Vista previa del espacio de dibujo"}>
            <video ref={videoRef} className={`camera-feed ${showCameraPreview ? "visible" : ""}`} playsInline muted />
            <canvas ref={canvasRef} className={`ar-canvas ${isAr ? "visible" : ""}`} />
            {!isAr && imageUrl && (
              <div
                className={`camera-art ${dragging ? "dragging" : ""}`}
                style={{ width: `min(${Math.min(75, Math.max(24, areaWidthCm * 0.85))}%, 340px)`, aspectRatio: imageAspect, transform: `translate(calc(-50% + ${drag.x}px), calc(-50% + ${drag.y}px)) scale(${size / 100}) rotate(${rotation}deg)`, opacity: opacity / 100 }}
                onPointerDown={onOverlayPointerDown}
                onPointerMove={onOverlayPointerMove}
                onPointerUp={onOverlayPointerUp}
                onPointerCancel={onOverlayPointerUp}
              >
                <NextImage src={imageUrl} alt="Imagen superpuesta para calcar" width={400} height={500} unoptimized draggable={false} />
              </div>
            )}
            {!showLiveView && (
              <>
                <div className="stage-wall">
                  <div className="wall-sunlight" />
                  {!imageUrl && <div className="art-frame" style={{ transform: `rotate(-1.3deg) scale(${size / 100})`, opacity: opacity / 100 }}>
                    <SampleArtwork />
                    <span className="frame-corner corner-tl" /><span className="frame-corner corner-tr" />
                    <span className="frame-corner corner-bl" /><span className="frame-corner corner-br" />
                  </div>}
                  <div className="wall-caption"><span>{icon("crosshair")}</span><small>{imageUrl ? "TU IMAGEN, LISTA PARA PROYECTAR" : "TU ESPACIO CREATIVO"}</small></div>
                  <div className="wall-lines" />
                </div>
                <div className="stage-overlay">
                  <div className="preview-chip"><span className="chip-dot" />VISTA PREVIA</div>
                  <div className="stage-hint"><span className="hint-icon">{icon("spark")}</span><span>{imageUrl ? "Ajusta el tamaño y la opacidad antes de proyectarla." : "Una imagen. Una superficie. Infinitas posibilidades."}</span></div>
                </div>
              </>
            )}
            {showLiveView && (
              <div className="live-badge"><span />EN DIRECTO</div>
            )}
            {showCameraPreview && !isAr && !imageUrl && (
              <button className="camera-upload-button" type="button" onClick={() => fileInputRef.current?.click()}>
                {icon("upload")}<span>Sube una imagen para proyectarla</span>
              </button>
            )}
            {isAr && !isPlaced && (
              <div className="aim-hint"><span className="aim-icon">{icon("crosshair")}</span><strong>{surfaceDetected ? "Superficie detectada" : "Mueve el dispositivo lentamente"}</strong><small>{surfaceDetected ? "Toca la imagen proyectada para fijarla" : "Apunta a una pared para ver la imagen"}</small></div>
            )}
            {isAr && isPlaced && (
              <div className="placed-badge"><span>{icon("check")}</span>IMAGEN FIJADA</div>
            )}
            {!isAr && imageUrl && (
              <div className="camera-tip"><span>{icon("rotate")}</span>Arrastra la imagen para definir el área</div>
            )}
          </div>
          <div className="stage-bottom">
            <div className="stage-meta"><span className="meta-icon">{icon("image")}</span><span>{imageName || "Inspiración botánica"}</span><span className="meta-separator">·</span><span>{imageUrl ? "Imagen personalizada" : "Vista de ejemplo"}</span></div>
            <span className="stage-dimensions">ESPACIO DE TRABAJO <span>01</span></span>
          </div>
        </div>
        {!showLiveView && (
          <div className="how-it-works">
            <div className="how-heading"><span className="eyebrow">TAN FÁCIL COMO DIBUJAR</span><span>3 pasos para crear</span></div>
            <div className="how-steps">
              <div className="how-step"><span className="how-number">01</span><div><strong>Elige</strong><small>Sube cualquier imagen</small></div></div>
              <span className="step-line" />
              <div className="how-step"><span className="how-number">02</span><div><strong>Proyecta</strong><small>Fíjala sobre tu pared</small></div></div>
              <span className="step-line" />
              <div className="how-step"><span className="how-number">03</span><div><strong>Calca</strong><small>Y dale vida a tu arte</small></div></div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
