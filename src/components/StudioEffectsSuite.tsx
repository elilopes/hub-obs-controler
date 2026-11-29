import React, { useState, useRef } from 'react';
import { 
  Sparkles, 
  Eye, 
  Camera, 
  Layers, 
  Sliders, 
  MousePointer, 
  Keyboard, 
  Gamepad2, 
  Sun, 
  Palette, 
  Box, 
  MessageSquare, 
  Mic, 
  MicOff, 
  Zap, 
  Check, 
  Copy, 
  RotateCcw, 
  Maximize, 
  Play, 
  Square, 
  ShieldCheck,
  Type,
  Move,
  Heart,
  Circle,
  Hexagon,
  Square as RectIcon
} from 'lucide-react';

interface StudioEffectsSuiteProps {
  onNotify?: (msg: string) => void;
  onApplyEffect?: (patch: Record<string, unknown>) => Promise<void>;
  sourceNames?: string[];
}

export const StudioEffectsSuite: React.FC<StudioEffectsSuiteProps> = ({ onNotify, onApplyEffect, sourceNames = [] }) => {
  const [activeTool, setActiveTool] = useState<
    'masks' | 'facetrack' | 'greenscreen' | 'inputoverlay' | 'stroke_glow' | 'dsk' | 'captions' | 'lumetric' | 'transform3d'
  >('masks');

  const [notification, setNotification] = useState<string | null>(null);

  const applyLiveEffect = async (patch: Record<string, unknown>, successMessage: string) => {
    if (!onApplyEffect) { triggerToast('Integração com OBS indisponível.'); return false; }
    try { await onApplyEffect(patch); triggerToast(successMessage); return true; }
    catch (error) { triggerToast('Não aplicado à live: ' + (error instanceof Error ? error.message : String(error))); return false; }
  };

  const triggerToast = (msg: string) => {
    setNotification(msg);
    if (onNotify) onNotify(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  // 1. ADVANCED MASKS STATE
  const [maskShape, setMaskShape] = useState<'circle' | 'squircle' | 'heart' | 'hexagon'>('squircle');
  const [maskCornerRadius, setMaskCornerRadius] = useState<number>(32);
  const [maskPosX, setMaskPosX] = useState<number>(80);
  const [maskPosY, setMaskPosY] = useState<number>(75);
  const [maskScale, setMaskScale] = useState<number>(100);
  const [maskEnabled, setMaskEnabled] = useState<boolean>(false);
  const [isDraggingMask, setIsDraggingMask] = useState<boolean>(false);
  const maskCanvasRef = useRef<HTMLDivElement | null>(null);

  const updateMaskPositionFromPointer = (clientX: number, clientY: number) => {
    if (!maskCanvasRef.current) return;
    const rect = maskCanvasRef.current.getBoundingClientRect();
    const x = Math.max(8, Math.min(92, Math.round(((clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(8, Math.min(92, Math.round(((clientY - rect.top) / rect.height) * 100)));
    setMaskPosX(x);
    setMaskPosY(y);
  };

  const handleMaskPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingMask(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) {}
  };

  const handleMaskPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingMask) return;
    e.preventDefault();
    updateMaskPositionFromPointer(e.clientX, e.clientY);
  };

  const handleMaskPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingMask) {
      setIsDraggingMask(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (_) {}
      e.stopPropagation();
      if (maskEnabled) void applyAdvancedMask(true, maskShape, maskScale, maskPosX, maskPosY, maskCornerRadius);
      else triggerToast('Prévia local ajustada. Aplique a máscara para enviá-la ao OBS.');
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    updateMaskPositionFromPointer(e.clientX, e.clientY);
    setIsDraggingMask(true);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingMask) {
      updateMaskPositionFromPointer(e.clientX, e.clientY);
    }
  };

  const handleCanvasPointerUp = () => {
    if (isDraggingMask) {
      setIsDraggingMask(false);
      if (maskEnabled) void applyAdvancedMask(true, maskShape, maskScale, maskPosX, maskPosY, maskCornerRadius);
      else triggerToast('Prévia local ajustada. Aplique a máscara para enviá-la ao OBS.');
    }
  };

  // 2. FACE TRACKING STATE
  const [faceTrackingEnabled, setFaceTrackingEnabled] = useState<boolean>(false);
  const [faceSensitivity, setFaceSensitivity] = useState<number>(70);
  const [faceSmoothness, setFaceSmoothness] = useState<number>(85);
  const [faceHeadroom, setFaceHeadroom] = useState<number>(20);
  const simulatedFaceCoords = { x: 50, y: 45 };

  // 3. BACKGROUND REMOVAL (SEM PANO VERDE) STATE
  const [bgRemovalMode, setBgRemovalMode] = useState<'blur' | 'virtual_green' | 'studio' | 'cyberpunk'>('blur');
  const [bgRemovalEnabled, setBgRemovalEnabled] = useState<boolean>(false);
  const [blurIntensity, setBlurIntensity] = useState<number>(18);
  const [edgeThreshold, setEdgeThreshold] = useState<number>(85);

  // 4. INPUT OVERLAY STATE
  const [overlayDevice, setOverlayDevice] = useState<'keyboard_mouse' | 'gamepad'>('keyboard_mouse');
  const [inputOverlayEnabled, setInputOverlayEnabled] = useState<boolean>(false);
  const [inputOverlayPort, setInputOverlayPort] = useState<number>(16899);
  const pressedKeys = new Set<string>();
  const mouseClicked: 'left' | 'right' | 'middle' | null = null;

  // 5. STROKE GLOW SHADOW STATE
  const [strokeColor, setStrokeColor] = useState<string>('#3b82f6');
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [glowColor, setGlowColor] = useState<string>('#60a5fa');
  const [glowRadius, setGlowRadius] = useState<number>(16);
  const [shadowBlur, setShadowBlur] = useState<number>(20);
  const [shadowOpacity, setShadowOpacity] = useState<number>(60);
  const [strokeGlowEnabled, setStrokeGlowEnabled] = useState<boolean>(false);

  // 6. DOWNSTREAM KEYER (DSK) STATE
  const [dskEnabled, setDskEnabled] = useState<boolean>(false);
  const [dskLogoText, setDskLogoText] = useState<string>('CANAL OFICIAL • AO VIVO');
  const [dskPosition, setDskPosition] = useState<'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'>('top-right');
  const [dskOpacity, setDskOpacity] = useState<number>(90);
  const [dskType, setDskType] = useState<'logo' | 'sponsor' | 'breaking_news'>('logo');

  // 7. REALTIME CAPTIONS (SPEECH-TO-TEXT) STATE
  const [captionsActive, setCaptionsActive] = useState<boolean>(false);
  const [captionStyle, setCaptionStyle] = useState<'classic_cc' | 'karaoke_gamer' | 'minimalist' | 'cyberpunk'>('karaoke_gamer');
  const [liveCaptionText, setLiveCaptionText] = useState<string>(
    ''
  );
  const speechRecognitionRef = useRef<any>(null);

  const handleToggleCaptions = async () => {
    const nextState = !captionsActive;
    if (nextState) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRecognition) { triggerToast('Legendas indisponíveis: este navegador não oferece Web Speech API.'); return; }
      try {
        const applied = await applyLiveEffect({ captionsEnabled: true, captionText: '', captionStyle }, 'Fonte de legendas criada no OBS; aguardando transcrição.');
        if (!applied) return;
        const recognition = new SpeechRecognition(); recognition.lang = 'pt-BR'; recognition.continuous = true; recognition.interimResults = false;
        recognition.onresult = (event: any) => {
          const transcript = event.results[event.results.length - 1]?.[0]?.transcript?.trim() || '';
          if (transcript) void applyLiveEffect({ captionsEnabled: true, captionText: transcript, captionStyle }, 'Legenda sincronizada na transmissão.').then(ok => { if (ok) setLiveCaptionText(transcript); });
        };
        recognition.onerror = (event: any) => { setCaptionsActive(false); speechRecognitionRef.current = null; triggerToast('Reconhecimento de voz interrompido: ' + String(event.error || 'erro desconhecido')); };
        recognition.start(); speechRecognitionRef.current = recognition; setCaptionsActive(true);
      } catch (error) { triggerToast('Não foi possível iniciar legendas reais: ' + (error instanceof Error ? error.message : String(error))); }
    } else {
      try {
        const applied = await applyLiveEffect({ captionsEnabled: false, captionText: '' }, 'Legendas removidas da transmissão.');
        if (!applied) return;
        if (speechRecognitionRef.current) { try { speechRecognitionRef.current.stop(); } catch {} }
        speechRecognitionRef.current = null; setCaptionsActive(false); setLiveCaptionText('');
      } catch (error) { triggerToast('Não foi possível remover legendas do OBS: ' + (error instanceof Error ? error.message : String(error))); }
    }
  };

  // 8. LUMETRIC CORRECTOR STATE (PREMIERE PRO INSPIRED)
  const [lumExposure, setLumExposure] = useState<number>(0);
  const [lumContrast, setLumContrast] = useState<number>(10);
  const [lumHighlights, setLumHighlights] = useState<number>(-5);
  const [lumShadows, setLumShadows] = useState<number>(5);
  const [lumTempKelvin, setLumTempKelvin] = useState<number>(5600); // 5600K daylight
  const [lumTint, setLumTint] = useState<number>(0);
  const [lumSaturation, setLumSaturation] = useState<number>(115);
  const [selectedLut, setSelectedLut] = useState<'none' | 'teal_orange' | 'vintage' | 'film_noir' | 'vivid' | 'clean_studio'>('teal_orange');
  const [selectedFilterSource, setSelectedFilterSource] = useState<string>('');
  const [colorGradeEnabled, setColorGradeEnabled] = useState<boolean>(false);

  const applyLutPreset = async (lut: typeof selectedLut) => {
    if (lut === 'teal_orange') {
      setLumTempKelvin(6200);
      setLumTint(-4);
      setLumContrast(25);
      setLumSaturation(125);
      triggerToast('Preset Teal & Orange selecionado; enviando filtro ao OBS...');
    } else if (lut === 'vintage') {
      setLumTempKelvin(5100);
      setLumContrast(5);
      setLumSaturation(85);
      triggerToast('Preset Vintage selecionado; enviando filtro ao OBS...');
    } else if (lut === 'film_noir') {
      setLumSaturation(0);
      setLumContrast(45);
      triggerToast('Preset Film Noir selecionado; enviando filtro ao OBS...');
    } else if (lut === 'clean_studio') {
      setLumTempKelvin(5600);
      setLumContrast(12);
      setLumSaturation(105);
      triggerToast('Preset Clean Studio selecionado; enviando filtro ao OBS...');
    }
    const applied = await applyColorGrade(lut);
    if (applied) { setSelectedLut(lut); setColorGradeEnabled(true); }
  };

  const applyInputOverlay = async (enabled: boolean, device = overlayDevice, port = inputOverlayPort) => applyLiveEffect({ inputOverlay: { enabled, device, port } }, enabled ? 'Fonte Input Overlay criada no OBS; aguardando conexão com o plugin.' : 'Input Overlay desativado nas cenas do OBS.');

  const applyBackgroundRemoval = async (enabled: boolean, mode = bgRemovalMode, blur = blurIntensity) => {
    const sourceName = selectedFilterSource || sourceNames[0];
    if (!sourceName) { triggerToast('Selecione uma fonte de webcam/vídeo para remover o fundo.'); return false; }
    const settings = { v2_PipelineId: 0, v2_BlurBg: mode === 'blur', v2_BlurBg_Factor: Math.max(0, Math.min(20, blur / 2)), v2_BlurBg_FocusRatio: 0 };
    return applyLiveEffect({ sourceFilter: { sourceName, filterName: 'Hub Background Removal', filterKind: 'background_removal', settings, enabled }, backgroundSource: { enabled: enabled && mode !== 'blur', theme: mode, foregroundSourceName: sourceName } }, enabled ? (mode === 'blur' ? 'Remoção de fundo com desfoque aplicada pelo plugin OBS.' : 'Recorte de fundo por IA e cenário virtual aplicados no OBS.') : 'Remoção de fundo desativada no OBS.');
  };

  const applyFaceTracker = async (enabled: boolean, sensitivity = faceSensitivity, smoothness = faceSmoothness) => {
    const sourceName = selectedFilterSource || sourceNames[0];
    if (!sourceName) { triggerToast('Selecione uma fonte de vídeo da cena ativa para Face Tracking.'); return false; }
    const settings = { track_z: 0.7, track_x: 0, track_y: 0, scale_max: 10, Kp: 0.01 + sensitivity / 100 * 1.99, Ki: 0.3, Td: 0.42, Tdlpf: smoothness / 100 * 5, Tdlpf_z: 6, att2_dB: -10 };
    return applyLiveEffect({ sourceFilter: { sourceName, filterName: 'Hub Face Tracker', filterKind: 'face_tracker_filter', settings, enabled } }, enabled ? 'Face Tracker do OBS aplicado e confirmado em ' + sourceName + '.' : 'Face Tracker desativado e confirmado em ' + sourceName + '.');
  };

  const colorTemperatureTint = (kelvin: number) => {
    const t = Math.max(-1, Math.min(1, (kelvin - 5600) / 2400));
    const red = Math.round(t > 0 ? 255 - 65 * t : 255);
    const green = Math.round(255 - 24 * Math.abs(t));
    const blue = Math.round(t < 0 ? 255 + 70 * t : 255);
    return (red << 16) | (green << 8) | blue;
  };
  const applyColorGrade = async (lut: typeof selectedLut) => {
    const sourceName = selectedFilterSource || sourceNames[0];
    if (!sourceName) { triggerToast('Nenhuma fonte de vídeo encontrada na cena ativa.'); return false; }
    const presetTemps: Record<typeof selectedLut, number> = { none: 5600, teal_orange: 6200, vintage: 5100, film_noir: 5600, vivid: 5600, clean_studio: 5600 };
    const presets: Record<typeof selectedLut, Record<string, number>> = {
      none: { gamma: 0, contrast: 0, brightness: 0, saturation: 0, hue_shift: 0, opacity: 1 },
      teal_orange: { gamma: 0, contrast: 0.25, brightness: 0.02, saturation: 0.25, hue_shift: -4, opacity: 1 },
      vintage: { gamma: 0.05, contrast: 0.05, brightness: 0.01, saturation: -0.15, hue_shift: -8, opacity: 1 },
      film_noir: { gamma: 0, contrast: 0.45, brightness: 0, saturation: -1, hue_shift: 0, opacity: 1 },
      vivid: { gamma: 0, contrast: 0.08, brightness: 0.02, saturation: 0.35, hue_shift: 0, opacity: 1 },
      clean_studio: { gamma: 0, contrast: 0.12, brightness: 0.01, saturation: 0.05, hue_shift: 0, opacity: 1 },
    };
    return applyLiveEffect({ sourceFilter: { sourceName, filterName: 'Hub Color Grade', filterKind: 'color_filter_v2', settings: { ...presets[lut], color_multiply: colorTemperatureTint(presetTemps[lut]), color_add: 0 } } }, 'Correção de cor aplicada pelo filtro nativo do OBS em ' + sourceName + '.');
  };
  const applyManualColorGrade = async (enabled: boolean, exposure = lumExposure, contrast = lumContrast, temperature = lumTempKelvin, saturation = lumSaturation) => {
    const sourceName = selectedFilterSource || sourceNames[0];
    if (!sourceName) { triggerToast('Selecione uma fonte de vídeo para aplicar Color Grade.'); return false; }
    const settings = { gamma: 0, contrast: contrast / 50 * 2, brightness: exposure / 20, saturation: (saturation - 100) / 100, hue_shift: 0, opacity: 1, color_multiply: colorTemperatureTint(temperature), color_add: 0 };
    return applyLiveEffect({ sourceFilter: { sourceName, filterName: 'Hub Color Grade', filterKind: 'color_filter_v2', settings, enabled } }, enabled ? 'Ajustes manuais de Color Grade aplicados e confirmados no OBS.' : 'Color Grade desativado e confirmado no OBS.');
  };

  // 9. 3D TRANSFORMS STATE
  const [rotX, setRotX] = useState<number>(12); // Pitch
  const [rotY, setRotY] = useState<number>(-18); // Yaw
  const [rotZ, setRotZ] = useState<number>(0); // Roll
  const [perspective, setPerspective] = useState<number>(800);
  const [depthZ, setDepthZ] = useState<number>(0);
  const [transform3DEnabled, setTransform3DEnabled] = useState<boolean>(false);

  const applyTransform3D = async (enabled: boolean, x = rotX, y = rotY, z = rotZ, depth = depthZ, perspectiveValue = perspective) => {
    const sourceName = selectedFilterSource || sourceNames[0];
    if (!sourceName) { triggerToast('Selecione uma fonte de vídeo da cena ativa para Transformação 3D.'); return false; }
    const settings = { 'Camera.Mode': 2, 'Camera.FieldOfView': 35 + (1200 - perspectiveValue) / 800 * 85, 'Position.X': 0, 'Position.Y': 0, 'Position.Z': depth, 'Rotation.X': x, 'Rotation.Y': y, 'Rotation.Z': z, 'Rotation.Order': 4, 'Scale.X': 100, 'Scale.Y': 100, 'Shear.X': 0, 'Shear.Y': 0, 'Mipmapping': true };
    return applyLiveEffect({ sourceFilter: { sourceName, filterName: 'Hub 3D Transform', filterKind: 'streamfx-filter-transform', settings, enabled } }, enabled ? 'Filtro 3D Transform do StreamFX aplicado e confirmado em ' + sourceName + '.' : 'Filtro 3D Transform desativado e confirmado em ' + sourceName + '.');
  };

  const applyStrokeGlow = async (enabled: boolean, borderColor = strokeColor, borderWidth = strokeWidth, neonColor = glowColor, neonRadius = glowRadius, shadowRadius = shadowBlur, shadowAlpha = shadowOpacity) => {
    const sourceName = selectedFilterSource || sourceNames[0];
    if (!sourceName) { triggerToast('Selecione uma fonte da cena ativa para Stroke/Glow/Shadow.'); return false; }
    const rgba = (hex: string) => { const value = hex.replace('#', ''); return [0, 2, 4].map(i => (parseInt(value.slice(i, i + 2), 16) / 255).toFixed(4)).join(','); };
    const stroke = rgba(borderColor), glow = rgba(neonColor);
    const shader = [
      'float4 mainImage(VertData v_in) : TARGET', '{',
      '  float4 base = image.Sample(textureSampler, v_in.uv);',
      '  float2 px = uv_pixel_interval;',
      '  float edge = 0.0;',
      '  float halo = 0.0;',
      '  edge = max(edge, image.Sample(textureSampler, v_in.uv + float2(px.x * '+borderWidth+'.0, 0.0)).a);',
      '  edge = max(edge, image.Sample(textureSampler, v_in.uv - float2(px.x * '+borderWidth+'.0, 0.0)).a);',
      '  edge = max(edge, image.Sample(textureSampler, v_in.uv + float2(0.0, px.y * '+borderWidth+'.0)).a);',
      '  edge = max(edge, image.Sample(textureSampler, v_in.uv - float2(0.0, px.y * '+borderWidth+'.0)).a);',
      '  edge = max(edge, image.Sample(textureSampler, v_in.uv + px * '+borderWidth+'.0).a);',
      '  edge = max(edge, image.Sample(textureSampler, v_in.uv - px * '+borderWidth+'.0).a);',
      '  halo = max(edge, image.Sample(textureSampler, v_in.uv + float2(px.x * '+neonRadius+'.0, 0.0)).a);',
      '  halo = max(halo, image.Sample(textureSampler, v_in.uv - float2(px.x * '+neonRadius+'.0, 0.0)).a);',
      '  halo = max(halo, image.Sample(textureSampler, v_in.uv + float2(0.0, px.y * '+neonRadius+'.0)).a);',
      '  halo = max(halo, image.Sample(textureSampler, v_in.uv - float2(0.0, px.y * '+neonRadius+'.0)).a);',
      '  float stroke_a = saturate(edge - base.a);',
      '  float glow_a = saturate(halo - base.a) * 0.72;',
      '  float shadow_a = image.Sample(textureSampler, v_in.uv - px * '+shadowRadius+'.0).a * '+(shadowAlpha/100).toFixed(4)+' * (1.0 - base.a);',
      '  float4 stroke_color = float4('+stroke+', 1.0);',
      '  float4 glow_color = float4('+glow+', 1.0);',
      '  float4 shadow_color = float4(0.0, 0.0, 0.0, 1.0);',
      '  float3 back_rgb = stroke_color.rgb * stroke_a + glow_color.rgb * glow_a + shadow_color.rgb * shadow_a;',
      '  float back_a = saturate(max(stroke_a, max(glow_a, shadow_a)));',
      '  float out_a = base.a + back_a * (1.0 - base.a);',
      '  float3 out_rgb = (base.rgb * base.a + back_rgb * (1.0 - base.a)) / max(out_a, 0.0001);',
      '  return float4(out_rgb, out_a);', '}'
    ].join('\n');
    const expand = Math.min(256, Math.ceil(Math.max(borderWidth, neonRadius, shadowRadius) + 2));
    const settings = { from_file: false, shader_text: shader, expand_left: expand, expand_right: expand, expand_top: expand, expand_bottom: expand, override_entire_effect: false };
    return applyLiveEffect({ sourceFilter: { sourceName, filterName: 'Hub Stroke Glow Shadow', filterKind: 'shader_filter', settings, enabled } }, enabled ? 'Shader Filter Stroke/Glow/Shadow aplicado e confirmado em ' + sourceName + '.' : 'Shader Filter Stroke/Glow/Shadow desativado em ' + sourceName + '.');
  };

  const applyAdvancedMask = async (enabled: boolean, shape = maskShape, scale = maskScale, x = maskPosX, y = maskPosY, corner = maskCornerRadius) => {
    const sourceName = selectedFilterSource || sourceNames[0];
    if (!sourceName) { triggerToast('Selecione uma fonte de vídeo da cena ativa para aplicar a máscara.'); return false; }
    const shapeCode = shape === 'circle'
      ? 'float d = length(p); float coverage = 1.0 - smoothstep(1.0 - feather, 1.0 + feather, d);'
      : shape === 'squircle'
        ? 'float exponent = '+(2 + corner / 100 * 6).toFixed(2)+'; float d = pow(abs(p.x), exponent) + pow(abs(p.y), exponent); float coverage = 1.0 - smoothstep(1.0 - feather, 1.0 + feather, d);'
        : shape === 'hexagon'
          ? 'float d = max(abs(p.y), abs(p.x) * 0.8660254 + abs(p.y) * 0.5); float coverage = 1.0 - smoothstep(1.0 - feather, 1.0 + feather, d);'
          : 'float heart = pow(p.x * p.x + p.y * p.y - 1.0, 3.0) - p.x * p.x * pow(p.y, 3.0); float coverage = 1.0 - smoothstep(-feather, feather, heart);';
    const shader = ['float4 mainImage(VertData v_in) : TARGET','{','  float4 color = image.Sample(textureSampler, v_in.uv);','  float2 p = v_in.uv - float2(0.5, 0.5);','  p.x *= uv_size.x / max(uv_size.y, 1.0);','  p /= 0.5;','  float feather = 0.015;', '  '+shapeCode,'  color.a *= saturate(coverage);','  return color;','}'].join('\n');
    const settings = { from_file: false, shader_text: shader, expand_left: 0, expand_right: 0, expand_top: 0, expand_bottom: 0, override_entire_effect: false };
    return applyLiveEffect({ sourceFilter: { sourceName, filterName: 'Hub Advanced Mask', filterKind: 'shader_filter', settings, enabled }, sceneItemTransform: { sourceName, positionXPercent: x, positionYPercent: y, scaleFactor: scale / 100, restore: !enabled } }, enabled ? 'Máscara aplicada ao vídeo e posição da fonte confirmada pelo OBS.' : 'Máscara desativada e transformação original da fonte restaurada pelo OBS.');
  };

  const toolTabs = [
    { id: 'masks', label: 'Advanced Masks', icon: <Heart className="w-4 h-4" /> },
    { id: 'facetrack', label: 'Face Tracking', icon: <Camera className="w-4 h-4" /> },
    { id: 'greenscreen', label: 'Remover Fundo (Sem Pano)', icon: <Eye className="w-4 h-4" /> },
    { id: 'inputoverlay', label: 'Input Overlay', icon: <Keyboard className="w-4 h-4" /> },
    { id: 'stroke_glow', label: 'Stroke Glow Shadow', icon: <Sun className="w-4 h-4" /> },
    { id: 'dsk', label: 'Downstream Keyer (DSK)', icon: <Layers className="w-4 h-4" /> },
    { id: 'captions', label: 'Legendas em Tempo Real', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'lumetric', label: 'Lumetric Corrector (Color Grade)', icon: <Palette className="w-4 h-4" /> },
    { id: 'transform3d', label: 'Transformações 3D', icon: <Box className="w-4 h-4" /> },
  ] as const;

  return (
    <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden space-y-4 p-5">
      
      {/* Toast */}
      {notification && (
        <div className="p-3 bg-indigo-600 text-white rounded-xl text-xs font-bold flex items-center justify-between shadow-md">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>{notification}</span>
          </div>
          <button onClick={() => setNotification(null)} className="text-white hover:text-indigo-200">✕</button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-purple-100 text-purple-700">
              <Sparkles className="w-5 h-5" />
            </span>
            <h3 className="font-bold text-slate-900 text-base">
              Estúdio de embelezamento com filtros & efeitos visuais
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Controle interativo em tempo real de máscaras de webcam, rastreamento de rosto, remoção de fundo por IA, overlay de teclado/mouse, correção de cor Lumetric e renderização 3D.
          </p>
        </div>
      </div>

      {/* Sub Tabs Navigation */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 border-b border-slate-200">
        {toolTabs.map((t) => {
          const isActive = activeTool === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTool(t.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TOOL 1: ADVANCED MASKS */}
      {activeTool === 'masks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 bg-purple-50/50 rounded-xl border border-purple-200 space-y-3">
              <h4 className="font-bold text-xs uppercase tracking-wider text-purple-900 flex items-center gap-2">
                <Heart className="w-4 h-4 text-purple-600" />
                Máscaras Avançadas e Recortes Personalizados
              </h4>
              <p className="text-xs text-slate-600">
                Adiciona máscaras avançadas de recorte (círculo, retângulo com bordas arredondadas, corações) para webcams e fontes, que podem facilmente serem movidas pela tela.
              </p>

              {/* Formas */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">Formato de Recorte</label>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { id: 'squircle', label: 'Arredondado', icon: <RectIcon className="w-4 h-4" /> },
                    { id: 'circle', label: 'Círculo', icon: <Circle className="w-4 h-4" /> },
                    { id: 'heart', label: 'Coração', icon: <Heart className="w-4 h-4" /> },
                    { id: 'hexagon', label: 'Hexágono', icon: <Hexagon className="w-4 h-4" /> },
                  ].map((shape) => (
                    <button
                      key={shape.id}
                      onClick={() => {
                        const nextShape = shape.id as any; setMaskShape(nextShape);
                        if (maskEnabled) void applyAdvancedMask(true, nextShape, maskScale, maskPosX, maskPosY, maskCornerRadius);
                      }}
                      className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition ${
                        maskShape === shape.id
                          ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      {shape.icon}
                      <span>{shape.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Posição X e Y móvel */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Posição X na Tela</span>
                    <span className="font-mono text-purple-700">{maskPosX}%</span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="90"
                    value={maskPosX}
                    onChange={(e) => { const value = Number(e.target.value); setMaskPosX(value); if (maskEnabled) void applyAdvancedMask(true, maskShape, maskScale, value, maskPosY, maskCornerRadius); }}
                    className="w-full accent-purple-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Posição Y na Tela</span>
                    <span className="font-mono text-purple-700">{maskPosY}%</span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="90"
                    value={maskPosY}
                    onChange={(e) => { const value = Number(e.target.value); setMaskPosY(value); if (maskEnabled) void applyAdvancedMask(true, maskShape, maskScale, maskPosX, value, maskCornerRadius); }}
                    className="w-full accent-purple-600"
                  />
                </div>
              </div>

              {/* Escala e Curvatura */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Tamanho / Escala</span>
                    <span className="font-mono text-purple-700">{maskScale}%</span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="150"
                    value={maskScale}
                    onChange={(e) => { const value = Number(e.target.value); setMaskScale(value); if (maskEnabled) void applyAdvancedMask(true, maskShape, value, maskPosX, maskPosY, maskCornerRadius); }}
                    className="w-full accent-purple-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Arredondamento</span>
                    <span className="font-mono text-purple-700">{maskCornerRadius}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="64"
                    value={maskCornerRadius}
                    onChange={(e) => { const value = Number(e.target.value); setMaskCornerRadius(value); if (maskEnabled) void applyAdvancedMask(true, maskShape, maskScale, maskPosX, maskPosY, value); }}
                    className="w-full accent-purple-600"
                  />
                </div>
              </div>

              <div className="space-y-2"><label className="text-xs font-bold text-slate-700">Fonte de vídeo que receberá a máscara</label><select value={selectedFilterSource || sourceNames[0] || ''} onChange={(e) => setSelectedFilterSource(e.target.value)} className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white"><option value="">Selecione uma fonte da cena ativa</option>{sourceNames.map(name => <option key={name} value={name}>{name}</option>)}</select><button type="button" onClick={() => { const enabled = !maskEnabled; void applyAdvancedMask(enabled).then(ok => { if (ok) setMaskEnabled(enabled); }); }} className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm"><Check className="w-4 h-4" /><span>{maskEnabled ? 'Desativar Máscara no OBS' : 'Aplicar Máscara na Fonte OBS'}</span></button><p className="text-[10px] text-slate-500">Requer o plugin exeldro/obs-shaderfilter. A forma é aplicada como filtro de vídeo real; posição e escala são confirmadas via transformação da cena.</p></div>
            </div>
          </div>

          {/* Preview da Cena com Máscara Móvel */}
          <div className="lg:col-span-6">
            <div
              ref={maskCanvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerLeave={handleCanvasPointerUp}
              className={`relative aspect-video bg-gradient-to-br from-slate-900 to-indigo-950 rounded-xl overflow-hidden border p-4 flex flex-col justify-between shadow-inner select-none ${
                isDraggingMask
                  ? 'border-purple-500 cursor-grabbing ring-2 ring-purple-500/40'
                  : 'border-slate-800 cursor-crosshair'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-slate-400 pointer-events-none">
                <span className="flex items-center gap-1.5">
                  <Move className="w-3.5 h-3.5 text-purple-400" />
                  <span>Preview de Transmissão (Canvas 1080p)</span>
                </span>
                <span className={`px-2 py-0.5 rounded font-mono transition ${
                  isDraggingMask
                    ? 'bg-purple-600 text-white font-bold animate-pulse'
                    : 'bg-purple-600/40 text-purple-300'
                }`}>
                  Posição: X={maskPosX}% Y={maskPosY}%
                </span>
              </div>

              {/* Webcam cortada com a máscara selecionada (Arrastável com mouse) */}
              <div
                onPointerDown={handleMaskPointerDown}
                onPointerMove={handleMaskPointerMove}
                onPointerUp={handleMaskPointerUp}
                onPointerCancel={handleMaskPointerUp}
                className={`absolute flex items-center justify-center shadow-2xl select-none touch-none ${
                  isDraggingMask
                    ? 'cursor-grabbing ring-4 ring-purple-400 scale-105 shadow-[0_0_25px_rgba(168,85,247,0.7)] z-20 transition-none'
                    : 'cursor-grab hover:scale-102 hover:ring-2 hover:ring-white/60 transition-all duration-150 z-10'
                } border-2 border-white/50`}
                style={{
                  left: `${maskPosX}%`,
                  top: `${maskPosY}%`,
                  transform: 'translate(-50%, -50%)',
                  width: `${140 * (maskScale / 100)}px`,
                  height: `${140 * (maskScale / 100)}px`,
                  borderRadius: maskShape === 'circle' ? '9999px' : maskShape === 'squircle' ? `${maskCornerRadius}px` : undefined,
                  clipPath: maskShape === 'heart' ? 'polygon(50% 15%, 80% 0%, 100% 20%, 100% 50%, 50% 100%, 0% 50%, 0% 20%, 20% 0%)' : maskShape === 'hexagon' ? 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)' : undefined,
                  background: 'linear-gradient(135deg, #f43f5e 0%, #8b5cf6 50%, #3b82f6 100%)',
                }}
              >
                {isDraggingMask && (
                  <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-slate-950/95 text-purple-300 font-mono text-[9px] px-2 py-0.5 rounded shadow pointer-events-none whitespace-nowrap border border-purple-500/50">
                    X: {maskPosX}% | Y: {maskPosY}%
                  </div>
                )}
                <div className="text-center text-white pointer-events-none">
                  <Camera className="w-6 h-6 mx-auto mb-1 opacity-90" />
                  <span className="text-[10px] font-bold uppercase tracking-wider block">Webcam</span>
                  <span className="text-[9px] opacity-80 font-mono">Arraste com o Mouse</span>
                </div>
              </div>

              <div className="text-center text-xs pointer-events-none">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full ${
                  isDraggingMask ? 'bg-purple-900/90 text-purple-200 border border-purple-500/60' : 'bg-slate-900/80 text-slate-400'
                }`}>
                  <Move className="w-3 h-3 text-purple-400" />
                  <span>
                    {isDraggingMask ? 'Arrastando máscara em tempo real...' : 'Clique e arraste a máscara com o mouse para qualquer posição da tela'}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOOL 2: FACE TRACKING */}
      {activeTool === 'facetrack' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-200 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs uppercase tracking-wider text-blue-900 flex items-center gap-2">
                  <Camera className="w-4 h-4 text-blue-600" />
                  Face Tracking (Câmera Acompanhar o Rosto)
                </h4>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={faceTrackingEnabled}
                    onChange={(e) => { const enabled = e.target.checked; void applyFaceTracker(enabled).then(ok => { if (ok) setFaceTrackingEnabled(enabled); }); }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Fonte de webcam/vídeo para rastreamento</label>
                <select value={selectedFilterSource || sourceNames[0] || ''} onChange={(e) => setSelectedFilterSource(e.target.value)} className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white">
                  <option value="">Selecione uma fonte da cena ativa</option>
                  {sourceNames.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </div>

              <p className="text-xs text-slate-600">
                Integra o filtro Face Tracker do OBS. Requer o plugin norihiro/obs-face-tracker e os modelos dlib instalados; a aplicação só é confirmada após o OBS criar e verificar o filtro na fonte selecionada.
              </p>

              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Sensibilidade do Rastreamento</span>
                    <span className="font-mono text-blue-700">{faceSensitivity}%</span>
                  </div>
                  <input
                    type="range"
                    min="20"
                    max="100"
                    value={faceSensitivity}
                    onChange={(e) => { const value = Number(e.target.value); setFaceSensitivity(value); if (faceTrackingEnabled) void applyFaceTracker(true, value, faceSmoothness); }}
                    className="w-full accent-blue-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Suavização de Movimento (Smoothness)</span>
                    <span className="font-mono text-blue-700">{faceSmoothness}%</span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    value={faceSmoothness}
                    onChange={(e) => { const value = Number(e.target.value); setFaceSmoothness(value); if (faceTrackingEnabled) void applyFaceTracker(true, faceSensitivity, value); }}
                    className="w-full accent-blue-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Margem Superior (Headroom)</span>
                    <span className="font-mono text-blue-700">{faceHeadroom}%</span>
                  </div>
                  <input
                    type="range"
                    min="5"
                    max="40"
                    value={faceHeadroom}
                    onChange={(e) => setFaceHeadroom(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center">
              {/* Simulated video frame */}
              <div 
                className="absolute border-2 border-emerald-400 bg-emerald-500/10 rounded-lg transition-all duration-300 flex flex-col items-center justify-center"
                style={{
                  left: `${simulatedFaceCoords.x}%`,
                  top: `${simulatedFaceCoords.y}%`,
                  width: '90px',
                  height: '110px',
                  transform: 'translate(-50%, -50%)',
                }}
              >
                <span className="text-[9px] font-mono font-bold text-emerald-400 bg-black/60 px-1 rounded -top-4 absolute">
                  FACE LOCK (1080p)
                </span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
              </div>

              <div className="absolute bottom-3 left-3 text-[11px] text-slate-400 bg-black/70 px-2 py-1 rounded">
                Plugin OBS controla o recorte; métricas não expostas pela API
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOOL 3: REMOVER FUNDO SEM PANO VERDE */}
      {activeTool === 'greenscreen' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-200 space-y-3">
              <h4 className="font-bold text-xs uppercase tracking-wider text-emerald-900 flex items-center gap-2">
                <Eye className="w-4 h-4 text-emerald-600" />
                Remover Fundo Sem Ter o Pano Verde (IA Virtual)
              </h4>
              <p className="text-xs text-slate-600">
Integra o plugin OBS Background Removal (filtro `background_removal`, pipeline MediaPipe). Requer plugin e modelo/pipeline compatíveis instalados; o Hub verifica a criação e ativação do filtro e a Browser Source de fundo.
              </p>

              <div className="space-y-1"><label className="text-xs font-bold text-slate-700">Fonte de webcam/vídeo</label><select value={selectedFilterSource || sourceNames[0] || ''} onChange={(e) => setSelectedFilterSource(e.target.value)} className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white"><option value="">Selecione uma fonte da cena ativa</option>{sourceNames.map(name => <option key={name} value={name}>{name}</option>)}</select></div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">Efeito de Fundo</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'blur', label: 'Desfoque Bokeh DSLR', desc: 'Desfoca o quarto/estúdio' },
                    { id: 'virtual_green', label: 'Cromaqui Verde Puro', desc: 'Gera fundo #00FF00' },
                    { id: 'studio', label: 'Estúdio Moderno', desc: 'Fundo corporativo clean' },
                    { id: 'cyberpunk', label: 'Cenário Cyberpunk', desc: 'Luzes neon e cidade' },
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      onClick={() => { const modeId = mode.id as any; void applyBackgroundRemoval(true, modeId).then(ok => { if (ok) { setBgRemovalMode(modeId); setBgRemovalEnabled(true); } }); }}
                      className={`p-2.5 rounded-xl border text-left transition ${
                        bgRemovalMode === mode.id
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      <span className="font-bold text-xs block">{mode.label}</span>
                      <span className={`text-[10px] ${bgRemovalMode === mode.id ? 'text-emerald-100' : 'text-slate-500'}`}>{mode.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                  <span>Intensidade do Desfoque / Recorte</span>
                  <span className="font-mono text-emerald-700">{blurIntensity}px</span>
                </div>
                <input
                  type="range"
                  min="4"
                  max="40"
                  value={blurIntensity}
                  onChange={(e) => { const value = Number(e.target.value); setBlurIntensity(value); if (bgRemovalEnabled) void applyBackgroundRemoval(true, bgRemovalMode, value); }}
                  className="w-full accent-emerald-600"
                />
              </div>
              <button type="button" onClick={() => { const enabled = !bgRemovalEnabled; void applyBackgroundRemoval(enabled).then(ok => { if (ok) setBgRemovalEnabled(enabled); }); }} className="w-full mt-3 rounded-lg bg-emerald-700 text-white p-2 text-xs font-bold">{bgRemovalEnabled ? 'Desativar Remoção de Fundo no OBS' : 'Aplicar Remoção de Fundo no OBS'}</button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-video rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center bg-slate-900 shadow-lg">
              {/* Background layer */}
              <div 
                className="absolute inset-0 transition-all duration-300"
                style={{
                  background: bgRemovalMode === 'virtual_green' 
                    ? '#00FF00' 
                    : bgRemovalMode === 'studio'
                    ? 'radial-gradient(circle, #334155 0%, #0f172a 100%)'
                    : bgRemovalMode === 'cyberpunk'
                    ? 'linear-gradient(135deg, #581c87 0%, #1e1b4b 100%)'
                    : 'linear-gradient(45deg, #1e293b 25%, #334155 75%)',
                  filter: bgRemovalMode === 'blur' ? `blur(${blurIntensity / 2}px)` : undefined,
                }}
              />

              {/* Foreground Subject */}
              <div className="relative z-10 p-4 bg-white/10 backdrop-blur-xs rounded-2xl border border-white/20 text-center text-white">
                <span className="w-12 h-12 rounded-full bg-emerald-500/80 flex items-center justify-center mx-auto mb-2 shadow-lg">
                  <Camera className="w-6 h-6 text-white" />
                </span>
                <span className="font-bold text-xs block">Prévia local da composição</span>
                <span className="text-[10px] text-emerald-300">Após aplicação, a live usa o filtro e a fonte de fundo do OBS</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOOL 4: INPUT OVERLAY */}
      {activeTool === 'inputoverlay' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 bg-indigo-50/50 rounded-xl border border-indigo-200 space-y-3">
              <h4 className="font-bold text-xs uppercase tracking-wider text-indigo-900 flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-indigo-600" />
                Input Overlay (Teclado, Mouse & Gamepad na Tela)
              </h4>
              <p className="text-xs text-slate-600">
A Browser Source recebe eventos globais do plugin Input Overlay por WebSocket local. Requer plugin instalado, servidor WebSocket habilitado e hook de teclado/mouse ou gamepad ativo no OBS.
              </p>

              <div className="space-y-1"><label className="text-xs font-bold text-slate-700">Porta WebSocket do plugin</label><input type="number" min="1" max="65535" value={inputOverlayPort} onChange={(e) => { const port = Math.max(1, Math.min(65535, Number(e.target.value) || 16899)); setInputOverlayPort(port); if (inputOverlayEnabled) void applyInputOverlay(true, overlayDevice, port); }} className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white" /><p className="text-[10px] text-slate-500">No OBS: Ferramentas → Input Overlay Settings → habilite WebSocket Server e o hook de teclado/mouse ou gamepad. Porta padrão 16899.</p></div>
              <div className="flex gap-2">
                <button
                  onClick={() => { void applyInputOverlay(true, 'keyboard_mouse').then(ok => { if (ok) { setOverlayDevice('keyboard_mouse'); setInputOverlayEnabled(true); } }); }}
                  className={`flex-1 p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                    overlayDevice === 'keyboard_mouse'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  <Keyboard className="w-4 h-4" />
                  <span>Teclado + Mouse</span>
                </button>

                <button
                  onClick={() => { void applyInputOverlay(true, 'gamepad').then(ok => { if (ok) { setOverlayDevice('gamepad'); setInputOverlayEnabled(true); } }); }}
                  className={`flex-1 p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                    overlayDevice === 'gamepad'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>Controle / Gamepad</span>
                </button>
              </div>

              <button type="button" onClick={() => { void applyInputOverlay(false).then(ok => { if (ok) setInputOverlayEnabled(false); }); }} disabled={!inputOverlayEnabled} className="w-full rounded-lg bg-slate-700 text-white p-2 text-xs font-bold disabled:opacity-40">Desativar Input Overlay no OBS</button>
              <div className="p-3 bg-white rounded-xl border border-slate-200 text-xs space-y-2">
                <span className="font-bold text-slate-800 block">Prévia local (não transmitida):</span>
                <p className="text-slate-500 text-[11px]">
                  A prévia local não captura eventos globais. Os eventos reais são desenhados diretamente pela Browser Source do OBS quando o plugin conecta.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    disabled
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      mouseClicked === 'left' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    Botão Esquerdo
                  </button>
                  <button
                    disabled
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      mouseClicked === 'right' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    Botão Direito
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center p-4">
              {overlayDevice === 'keyboard_mouse' ? (
                <div className="p-4 bg-black/80 backdrop-blur-md rounded-2xl border border-white/20 shadow-2xl flex items-center gap-6">
                  {/* WASD Cluster */}
                  <div className="flex flex-col items-center gap-1.5">
                    <span
                      className={`w-10 h-10 rounded-lg flex items-center justify-center font-bold font-mono text-sm border transition-all ${
                        pressedKeys.has('W') ? 'bg-indigo-600 text-white border-indigo-400 shadow-lg shadow-indigo-500/50 scale-105' : 'bg-slate-900 text-slate-400 border-slate-700'
                      }`}
                    >
                      W
                    </span>
                    <div className="flex gap-1.5">
                      {['A', 'S', 'D'].map((key) => (
                        <span
                          key={key}
                          className={`w-10 h-10 rounded-lg flex items-center justify-center font-bold font-mono text-sm border transition-all ${
                            pressedKeys.has(key) ? 'bg-indigo-600 text-white border-indigo-400 shadow-lg shadow-indigo-500/50 scale-105' : 'bg-slate-900 text-slate-400 border-slate-700'
                          }`}
                        >
                          {key}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Mouse Virtual */}
                  <div className="w-16 h-24 rounded-2xl border-2 border-slate-700 bg-slate-900 flex flex-col overflow-hidden">
                    <div className="flex h-10 border-b border-slate-800">
                      <div className={`flex-1 border-r border-slate-800 transition ${mouseClicked === 'left' ? 'bg-indigo-600' : ''}`} />
                      <div className={`flex-1 transition ${mouseClicked === 'right' ? 'bg-indigo-600' : ''}`} />
                    </div>
                    <div className="flex-1 flex items-center justify-center">
                      <div className="w-2 h-4 rounded-full bg-slate-700"></div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-5 bg-black/80 backdrop-blur-md rounded-2xl border border-white/20 shadow-2xl text-center space-y-2">
                  <Gamepad2 className="w-12 h-12 text-indigo-400 mx-auto animate-pulse" />
                  <span className="font-bold text-xs text-white block">Gamepad Xbox / PlayStation Ativo</span>
                  <span className="text-[10px] text-slate-400 font-mono">Gatilhos RT/LT e Analógicos Mapeados</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOOL 5: STROKE GLOW SHADOW */}
      {activeTool === 'stroke_glow' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-200 space-y-3">
              <h4 className="font-bold text-xs uppercase tracking-wider text-blue-900 flex items-center gap-2">
                <Sun className="w-4 h-4 text-blue-600" />
                Stroke, Glow & Shadow (Bordas, Brilho & Sombras)
              </h4>
              <p className="text-xs text-slate-600">
                Aplica contorno, glow e sombra por shader no OBS. Requer o plugin exeldro/obs-shaderfilter; o contorno externo depende de transparência/canal alpha na fonte.
              </p>
              <div className="space-y-1"><label className="text-xs font-bold text-slate-700">Fonte que receberá o shader</label><select value={selectedFilterSource || sourceNames[0] || ''} onChange={(e) => setSelectedFilterSource(e.target.value)} className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white"><option value="">Selecione uma fonte da cena ativa</option>{sourceNames.map(name => <option key={name} value={name}>{name}</option>)}</select></div>

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Cor da Borda (Stroke)</label>
                    <input
                      type="color"
                      value={strokeColor}
                      onChange={(e) => { const value = e.target.value; setStrokeColor(value); if (strokeGlowEnabled) void applyStrokeGlow(true, value, strokeWidth, glowColor, glowRadius, shadowBlur, shadowOpacity); }}
                      className="w-full h-9 rounded cursor-pointer border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Cor do Brilho (Glow)</label>
                    <input
                      type="color"
                      value={glowColor}
                      onChange={(e) => { const value = e.target.value; setGlowColor(value); if (strokeGlowEnabled) void applyStrokeGlow(true, strokeColor, strokeWidth, value, glowRadius, shadowBlur, shadowOpacity); }}
                      className="w-full h-9 rounded cursor-pointer border border-slate-300"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Espessura da Borda</span>
                    <span className="font-mono text-blue-700">{strokeWidth}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="16"
                    value={strokeWidth}
                    onChange={(e) => { const value = Number(e.target.value); setStrokeWidth(value); if (strokeGlowEnabled) void applyStrokeGlow(true, strokeColor, value, glowColor, glowRadius, shadowBlur, shadowOpacity); }}
                    className="w-full accent-blue-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Raio de Brilho Neon (Glow)</span>
                    <span className="font-mono text-blue-700">{glowRadius}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="40"
                    value={glowRadius}
                    onChange={(e) => { const value = Number(e.target.value); setGlowRadius(value); if (strokeGlowEnabled) void applyStrokeGlow(true, strokeColor, strokeWidth, glowColor, value, shadowBlur, shadowOpacity); }}
                    className="w-full accent-blue-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1"><span>Deslocamento da Sombra</span><span className="font-mono text-blue-700">{shadowBlur}px</span></div>
                  <input type="range" min="0" max="40" value={shadowBlur} onChange={(e) => { const value = Number(e.target.value); setShadowBlur(value); if (strokeGlowEnabled) void applyStrokeGlow(true, strokeColor, strokeWidth, glowColor, glowRadius, value, shadowOpacity); }} className="w-full accent-blue-600" />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1"><span>Opacidade da Sombra</span><span className="font-mono text-blue-700">{shadowOpacity}%</span></div>
                  <input type="range" min="0" max="100" value={shadowOpacity} onChange={(e) => { const value = Number(e.target.value); setShadowOpacity(value); if (strokeGlowEnabled) void applyStrokeGlow(true, strokeColor, strokeWidth, glowColor, glowRadius, shadowBlur, value); }} className="w-full accent-blue-600" />
                </div>
              </div>
              <button type="button" onClick={() => { const enabled = !strokeGlowEnabled; void applyStrokeGlow(enabled).then(ok => { if (ok) setStrokeGlowEnabled(enabled); }); }} className="w-full rounded-lg bg-blue-700 text-white p-2 text-xs font-bold">{strokeGlowEnabled ? 'Desativar Stroke / Glow / Shadow no OBS' : 'Aplicar Stroke / Glow / Shadow no OBS'}</button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center p-6">
              <div
                className="w-48 h-32 rounded-2xl bg-gradient-to-tr from-slate-800 to-slate-900 flex flex-col items-center justify-center text-white transition-all duration-200"
                style={{
                  border: `${strokeWidth}px solid ${strokeColor}`,
                  boxShadow: `0 0 ${glowRadius}px ${glowColor}, 0 20px ${shadowBlur}px rgba(0,0,0,${shadowOpacity / 100})`,
                }}
              >
                <Sparkles className="w-6 h-6 mb-1 text-cyan-400" />
                <span className="text-xs font-bold">Elemento com Stroke & Glow</span>
                <span className="text-[10px] text-slate-400 font-mono">Borda + Neon + Sombra</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOOL 6: DOWNSTREAM KEYER (DSK) */}
      {activeTool === 'dsk' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 bg-amber-50/50 rounded-xl border border-amber-200 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs uppercase tracking-wider text-amber-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-600" />
                  Downstream Keyer (DSK - Camada Persistente Global)
                </h4>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dskEnabled}
                    onChange={(e) => { const enabled = e.target.checked; void applyLiveEffect({ dskEnabled: enabled, dskText: dskLogoText, dskPosition, dskOpacity }, enabled ? 'Overlay DSK confirmado na cena ativa.' : 'Overlay DSK removido da cena ativa.').then(ok => { if (ok) setDskEnabled(enabled); }); }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                </label>
              </div>

              <p className="text-xs text-slate-600">
                Adiciona uma camada persistente (como logos, marcas d'água, placar ou alertas) que permanece fixa por cima de todas as cenas sem precisar cloná-las individualmente no OBS.
              </p>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Texto do Logo / Marca d'Água</label>
                <input
                  type="text"
                  value={dskLogoText}
                  onChange={(e) => { const value = e.target.value; setDskLogoText(value); if (dskEnabled) void applyLiveEffect({ dskEnabled: true, dskText: value, dskPosition, dskOpacity }, 'Texto DSK atualizado na transmissão.'); }}
                  className="w-full border border-slate-300 rounded-lg p-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Posição na Tela</label>
                  <select
                    value={dskPosition}
                    onChange={(e) => { const value = e.target.value as any; setDskPosition(value); if (dskEnabled) void applyLiveEffect({ dskEnabled: true, dskText: dskLogoText, dskPosition: value, dskOpacity }, 'Posição DSK atualizada na transmissão.'); }}
                    className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white"
                  >
                    <option value="top-right">Canto Superior Direito</option>
                    <option value="top-left">Canto Superior Esquerdo</option>
                    <option value="bottom-right">Canto Inferior Direito</option>
                    <option value="bottom-left">Canto Inferior Esquerdo</option>
                  </select>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Opacidade</span>
                    <span className="font-mono text-amber-700">{dskOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min="20"
                    max="100"
                    value={dskOpacity}
                    onChange={(e) => { const value = Number(e.target.value); setDskOpacity(value); if (dskEnabled) void applyLiveEffect({ dskEnabled: true, dskText: dskLogoText, dskPosition, dskOpacity: value }, 'Opacidade DSK atualizada na transmissão.'); }}
                    className="w-full accent-amber-600"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-video bg-gradient-to-br from-slate-900 to-slate-800 rounded-xl overflow-hidden border border-slate-800 p-4">
              {dskEnabled && (
                <div
                  className={`absolute z-30 px-3 py-1.5 rounded-lg bg-black/80 backdrop-blur-md text-white font-bold text-xs border border-white/20 shadow-xl flex items-center gap-2 ${
                    dskPosition === 'top-right' ? 'top-3 right-3' : dskPosition === 'top-left' ? 'top-3 left-3' : dskPosition === 'bottom-right' ? 'bottom-3 right-3' : 'bottom-3 left-3'
                  }`}
                  style={{ opacity: dskOpacity / 100 }}
                >
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping"></span>
                  <span>{dskLogoText}</span>
                </div>
              )}

              <div className="h-full flex items-center justify-center text-slate-500 text-xs">
                O elemento DSK permanece sobreposto independente da cena trocada
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOOL 7: LEGENDAS AUTOMATIZADAS EM TEMPO REAL */}
      {activeTool === 'captions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-200 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs uppercase tracking-wider text-emerald-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  Legendas Automatizadas e Acessíveis em Tempo Real
                </h4>
                <button
                  onClick={handleToggleCaptions}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition flex items-center gap-1.5 ${
                    captionsActive ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {captionsActive ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                  <span>{captionsActive ? 'Legendas ON' : 'Ativar Mic'}</span>
                </button>
              </div>

              <p className="text-xs text-slate-600">
                Transcreve a voz do apresentador diretamente para a tela com acessibilidade total, oferecendo estilos personalizáveis para streamers e corporativo.
              </p>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">Estilo Visual das Legendas</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'karaoke_gamer', label: 'Gamer Karaokê', desc: 'Amarelo neon destacado' },
                    { id: 'classic_cc', label: 'Closed Caption TV', desc: 'Fundo preto clássico' },
                    { id: 'minimalist', label: 'Minimalista Clean', desc: 'Texto branco suave' },
                    { id: 'cyberpunk', label: 'Cyberpunk Neon', desc: 'Bordas cian e roxas' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      onClick={() => { const style = st.id as any; if (captionsActive) void applyLiveEffect({ captionsEnabled: true, captionText: liveCaptionText, captionStyle: style }, 'Estilo de legenda atualizado na transmissão.').then(ok => { if (ok) setCaptionStyle(style); }); else setCaptionStyle(style); }}
                      className={`p-2.5 rounded-xl border text-left transition ${
                        captionStyle === st.id
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      <span className="font-bold text-xs block">{st.label}</span>
                      <span className={`text-[10px] ${captionStyle === st.id ? 'text-emerald-100' : 'text-slate-500'}`}>{st.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800 flex flex-col justify-end p-5">
              {/* Caption Overlay */}
              <div
                className={`mx-auto max-w-md p-3 text-center transition-all ${
                  captionStyle === 'classic_cc'
                    ? 'bg-black text-white font-mono font-bold text-sm tracking-wide'
                    : captionStyle === 'karaoke_gamer'
                    ? 'bg-black/80 backdrop-blur-xs text-yellow-300 font-black text-sm rounded-xl border border-yellow-500/40 shadow-xl'
                    : captionStyle === 'cyberpunk'
                    ? 'bg-purple-950/80 text-cyan-300 font-mono font-bold text-xs rounded-lg border border-cyan-400 shadow-lg shadow-cyan-500/30'
                    : 'bg-white/20 backdrop-blur-md text-white font-sans text-xs rounded-full px-5 py-2 shadow-sm'
                }`}
              >
                "{liveCaptionText}"
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOOL 8: LUMETRIC CORRECTOR */}
      {activeTool === 'lumetric' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 bg-purple-50/50 rounded-xl border border-purple-200 space-y-3">
              <h4 className="font-bold text-xs uppercase tracking-wider text-purple-900 flex items-center gap-2">
                <Palette className="w-4 h-4 text-purple-600" />
                Lumetric Corrector (Correção de Cor & Presets Cinematográficos)
              </h4>
              <p className="text-xs text-slate-600">
                Controles de exposição, contraste e temperatura, com presets aplicados por filtro Color Correction nativo do OBS.
              </p>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Fonte de vídeo que receberá o filtro nativo do OBS</label>
                <select value={selectedFilterSource || sourceNames[0] || ''} onChange={(e) => setSelectedFilterSource(e.target.value)} className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white">
                  <option value="">Selecione uma fonte da cena ativa</option>
                  {sourceNames.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
                <p className="text-[10px] text-slate-500">Os presets abaixo são aplicados como Color Correction nativo do OBS; não carregam arquivos LUT .cube.</p>
              </div>

              {/* Presets de Color Grade */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Filtros Cinematográficos (Color Grade de 1 Clique)</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'teal_orange', label: 'Teal & Orange' },
                    { id: 'vintage', label: 'Vintage 35mm' },
                    { id: 'film_noir', label: 'Film Noir P&B' },
                    { id: 'clean_studio', label: 'Clean Studio' },
                    { id: 'vivid', label: 'Vivid Pop' },
                    { id: 'none', label: 'Neutro / Reset' },
                  ].map((lut) => (
                    <button
                      key={lut.id}
                      onClick={() => applyLutPreset(lut.id as any)}
                      className={`p-2 rounded-lg border text-[11px] font-bold transition ${
                        selectedLut === lut.id
                          ? 'bg-purple-600 text-white border-purple-600'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      {lut.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sliders Lumetric */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1">
                    <span>Exposição</span>
                    <span className="font-mono text-purple-700">{lumExposure > 0 ? `+${lumExposure}` : lumExposure}</span>
                  </div>
                  <input
                    type="range"
                    min="-20"
                    max="20"
                    value={lumExposure}
                    onChange={(e) => { const value = Number(e.target.value); setLumExposure(value); if (colorGradeEnabled) void applyManualColorGrade(true, value, lumContrast, lumTempKelvin, lumSaturation); }}
                    className="w-full accent-purple-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1">
                    <span>Contraste</span>
                    <span className="font-mono text-purple-700">{lumContrast > 0 ? `+${lumContrast}` : lumContrast}</span>
                  </div>
                  <input
                    type="range"
                    min="-50"
                    max="50"
                    value={lumContrast}
                    onChange={(e) => { const value = Number(e.target.value); setLumContrast(value); if (colorGradeEnabled) void applyManualColorGrade(true, lumExposure, value, lumTempKelvin, lumSaturation); }}
                    className="w-full accent-purple-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1">
                    <span>Temperatura Kelvin</span>
                    <span className="font-mono text-purple-700">{lumTempKelvin}K</span>
                  </div>
                  <input
                    type="range"
                    min="3200"
                    max="8000"
                    step="100"
                    value={lumTempKelvin}
                    onChange={(e) => { const value = Number(e.target.value); setLumTempKelvin(value); if (colorGradeEnabled) void applyManualColorGrade(true, lumExposure, lumContrast, value, lumSaturation); }}
                    className="w-full accent-purple-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1">
                    <span>Saturação</span>
                    <span className="font-mono text-purple-700">{lumSaturation}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="200"
                    value={lumSaturation}
                    onChange={(e) => { const value = Number(e.target.value); setLumSaturation(value); if (colorGradeEnabled) void applyManualColorGrade(true, lumExposure, lumContrast, lumTempKelvin, value); }}
                    className="w-full accent-purple-600"
                  />
                </div>
              </div>
              <button type="button" onClick={() => { const enabled = !colorGradeEnabled; void (enabled ? applyManualColorGrade(true) : applyManualColorGrade(false)).then(ok => { if (ok) setColorGradeEnabled(enabled); }); }} className="w-full rounded-lg bg-purple-700 text-white p-2 text-xs font-bold">{colorGradeEnabled ? 'Desativar Color Grade no OBS' : 'Aplicar Ajustes Manuais no OBS'}</button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div
              className="relative aspect-video rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center shadow-lg transition-all"
              style={{
                filter: `contrast(${1 + lumContrast / 100}) brightness(${1 + lumExposure / 50}) saturate(${lumSaturation / 100})`,
                background: lumTempKelvin > 6000 ? '#e0f2fe' : lumTempKelvin < 5000 ? '#ffedd5' : '#1e293b',
              }}
            >
              <div className="text-center p-4 bg-black/60 rounded-xl text-white backdrop-blur-xs">
                <span className="text-xs font-bold block">Preview de Cor Lumetric</span>
                <span className="text-[10px] text-purple-300 font-mono">Preset: {selectedLut} | {lumTempKelvin}K</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOOL 9: TRANSFORMAÇÕES 3D */}
      {activeTool === 'transform3d' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 bg-cyan-50/50 rounded-xl border border-cyan-200 space-y-3">
              <h4 className="font-bold text-xs uppercase tracking-wider text-cyan-900 flex items-center gap-2">
                <Box className="w-4 h-4 text-cyan-600" />
                Transformações 3D em Tempo Real
              </h4>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Fonte que receberá a transformação 3D</label>
                <select value={selectedFilterSource || sourceNames[0] || ''} onChange={(e) => setSelectedFilterSource(e.target.value)} className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white">
                  <option value="">Selecione uma fonte da cena ativa</option>
                  {sourceNames.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </div>
              <p className="text-xs text-slate-600">
                Rotacione qualquer fonte nos eixos X, Y e Z com profundidade e perspectiva espacial para apresentações dinâmicas e overlays gamers.
              </p>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1">
                    <span>Rotação X (Pitch / Inclinação Vertical)</span>
                    <span className="font-mono text-cyan-700">{rotX}°</span>
                  </div>
                  <input
                    type="range"
                    min="-45"
                    max="45"
                    value={rotX}
                    onChange={(e) => { const value = Number(e.target.value); setRotX(value); if (transform3DEnabled) void applyTransform3D(true, value, rotY, rotZ, depthZ, perspective); }}
                    className="w-full accent-cyan-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1">
                    <span>Rotação Y (Yaw / Rotação Horizontal)</span>
                    <span className="font-mono text-cyan-700">{rotY}°</span>
                  </div>
                  <input
                    type="range"
                    min="-45"
                    max="45"
                    value={rotY}
                    onChange={(e) => { const value = Number(e.target.value); setRotY(value); if (transform3DEnabled) void applyTransform3D(true, rotX, value, rotZ, depthZ, perspective); }}
                    className="w-full accent-cyan-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1"><span>Rotação Z (Roll)</span><span className="font-mono text-cyan-700">{rotZ}°</span></div>
                  <input type="range" min="-180" max="180" value={rotZ} onChange={(e) => { const value = Number(e.target.value); setRotZ(value); if (transform3DEnabled) void applyTransform3D(true, rotX, rotY, value, depthZ, perspective); }} className="w-full accent-cyan-600" />
                </div>
                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1"><span>Profundidade Z</span><span className="font-mono text-cyan-700">{depthZ}</span></div>
                  <input type="range" min="-100" max="100" value={depthZ} onChange={(e) => { const value = Number(e.target.value); setDepthZ(value); if (transform3DEnabled) void applyTransform3D(true, rotX, rotY, rotZ, value, perspective); }} className="w-full accent-cyan-600" />
                </div>
                <div>
                  <div className="flex justify-between font-bold text-slate-700 mb-1">
                    <span>Perspectiva 3D</span>
                    <span className="font-mono text-cyan-700">{perspective}px</span>
                  </div>
                  <input
                    type="range"
                    min="400"
                    max="1200"
                    value={perspective}
                    onChange={(e) => { const value = Number(e.target.value); setPerspective(value); if (transform3DEnabled) void applyTransform3D(true, rotX, rotY, rotZ, depthZ, value); }}
                    className="w-full accent-cyan-600"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <button type="button" onClick={() => { const enabled = !transform3DEnabled; void applyTransform3D(enabled).then(ok => { if (ok) setTransform3DEnabled(enabled); }); }} className="w-full rounded-lg bg-cyan-700 text-white p-2 text-xs font-bold mb-3">{transform3DEnabled ? 'Desativar Transformação 3D no OBS' : 'Aplicar Transformação 3D no OBS'}</button>
            <p className="text-[10px] text-slate-500 mb-2">Usa o filtro StreamFX `streamfx-filter-transform`. Requer StreamFX instalado e carregado no OBS.</p>
            <div 
              className="relative aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center p-6"
              style={{ perspective: `${perspective}px` }}
            >
              <div
                className="w-56 h-36 rounded-2xl bg-gradient-to-tr from-cyan-600 via-blue-600 to-indigo-700 p-4 text-white shadow-2xl flex flex-col justify-between transition-transform duration-100"
                style={{
                  transform: `rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg)`,
                  transformStyle: 'preserve-3d',
                }}
              >
                <div className="flex justify-between items-center text-[10px]">
                  <span className="font-bold">Eixo 3D Spatial</span>
                  <span className="bg-black/40 px-1.5 py-0.5 rounded font-mono">Prévia local</span>
                </div>
                <div className="text-center font-bold text-sm tracking-wide">
                  Prévia 3D local — não transmitida
                </div>
                <div className="text-[10px] text-cyan-200 text-center font-mono">
                  Pitch: {rotX}° | Yaw: {rotY}°
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
