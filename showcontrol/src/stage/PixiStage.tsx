import { useRef, useEffect, useCallback, useState } from 'react';
import { Application, Container, Sprite, RenderTexture, Texture, Graphics } from 'pixi.js';
import { useAppStore } from '../stores/appStore';
import { useRealtimeStore } from '../stores/realtimeStore';
import { useSceneBlending, useSceneGlobalSettings } from '../scenes/hooks/useSceneBlending';
import { computeTransform, Transform, imageToScreen } from './coord';
import { createGlowTexture, createLedSprite } from './LedSprite';
import { computeLedPositions } from '../strips/stripModel';
import {
  PATTERN_REGISTRY,
  prepareScannerTrail,
  scannerTrailPattern,
  prepareSparkle,
  sparklePattern,
  createScannerTrailState,
  createSparkleState,
  legacyToPatternContext,
  createLedContext,
  createStripContext,
  type LedOutput,
  type TrailState,
  type SparkleState,
  type EffectConfig,
  type EffectType,
} from '../core/patterns';
import { handlePointerDown, handlePointerMove, handlePointerUp } from '../strips/stripEditor';

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const applyGlobalColor = (tint: number, brightness: number, gamma: number): number => {
  const r = (tint >> 16) & 0xff;
  const g = (tint >> 8) & 0xff;
  const b = tint & 0xff;

  const toChannel = (value: number) => {
    const normalized = value / 255;
    const adjusted = Math.pow(normalized, gamma) * brightness;
    return Math.round(clamp01(adjusted) * 255);
  };

  return (toChannel(r) << 16) | (toChannel(g) << 8) | toChannel(b);
};

export function PixiStage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const bgSpriteRef = useRef<Sprite | null>(null);
  const stripContainerRef = useRef<Container | null>(null);
  const previewLineRef = useRef<Graphics | null>(null);
  const selectionBoxRef = useRef<Graphics | null>(null);
  const glowTextureRef = useRef<RenderTexture | null>(null);
  const spritePoolRef = useRef<Map<string, Sprite[]>>(new Map());
  // Per-strip state for stateful patterns
  const scannerStatesRef = useRef<Map<string, TrailState>>(new Map());
  const sparkleStatesRef = useRef<Map<string, SparkleState>>(new Map());
  const lastEffectTypeRef = useRef<Map<string, EffectType>>(new Map());
  const [isReady, setIsReady] = useState(false);

  const backgroundImage = useAppStore((s) => s.backgroundImage);
  const backgroundSize = useAppStore((s) => s.backgroundSize);
  const strips = useAppStore((s) => s.strips);
  const selectedStripId = useAppStore((s) => s.selectedStripId);
  const editorMode = useAppStore((s) => s.editorMode);

  // Use scene-blended effects and global settings
  const blendedEffects = useSceneBlending();
  const { brightness: globalBrightness, gamma: globalGamma } = useSceneGlobalSettings();

  // Initialize Pixi Application
  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    let app: Application | null = new Application();
    let resizeObserver: ResizeObserver | null = null;
    let glowTextureTimeout: number | null = null;

    const initApp = async () => {
      if (!app) return;

      await app.init({
        background: '#0a0d12',
        width: container.clientWidth || 800,
        height: container.clientHeight || 600,
        antialias: true,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
      });

      // Check if we were destroyed during init
      if (!app || !app.stage) return;

      container.appendChild(app.canvas);
      appRef.current = app;

      // Create strip container first
      const stripContainer = new Container();
      stripContainerRef.current = stripContainer;
      app.stage.addChild(stripContainer);

      const previewLine = new Graphics();
      previewLineRef.current = previewLine;
      app.stage.addChild(previewLine);

      const selectionBox = new Graphics();
      selectionBoxRef.current = selectionBox;
      app.stage.addChild(selectionBox);

      // Create glow texture after a short delay to ensure renderer is ready
      glowTextureTimeout = window.setTimeout(() => {
        if (!app || !app.renderer) return;

        try {
          glowTextureRef.current = createGlowTexture(app);
          setIsReady(true);
        } catch (e) {
          console.warn('Failed to create glow texture:', e);
          setIsReady(true); // Still set ready so UI works
        }
      }, 50);

      // Handle resize manually
      resizeObserver = new ResizeObserver(() => {
        if (app && app.renderer) {
          app.renderer.resize(container.clientWidth, container.clientHeight);
        }
      });
      resizeObserver.observe(container);
    };

    initApp();

    return () => {
      // Stop observing first
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }

      // Stop ticker and destroy app
      if (app) {
        app.ticker.stop();
        app.destroy(true, { children: true });
        app = null;
      }

      if (glowTextureTimeout !== null) {
        window.clearTimeout(glowTextureTimeout);
        glowTextureTimeout = null;
      }

      appRef.current = null;
      glowTextureRef.current = null;
      stripContainerRef.current = null;
      previewLineRef.current = null;
      selectionBoxRef.current = null;
      spritePoolRef.current.clear();
      sparkleStatesRef.current.clear();
      scannerStatesRef.current.clear();
      lastEffectTypeRef.current.clear();
      setIsReady(false);
    };
  }, []);

  // Compute transform
  const transform = useCallback((): Transform => {
    const app = appRef.current;
    if (!app || !backgroundSize) {
      return { scale: 1, offsetX: 0, offsetY: 0 };
    }

    return computeTransform(
      app.screen.width,
      app.screen.height,
      backgroundSize.x,
      backgroundSize.y
    );
  }, [backgroundSize]);

  // Handle background image
  useEffect(() => {
    const app = appRef.current;
    if (!app || !isReady) return undefined;

    // Remove old background
    if (bgSpriteRef.current) {
      app.stage.removeChild(bgSpriteRef.current);
      bgSpriteRef.current.destroy({ texture: true, textureSource: true });
      bgSpriteRef.current = null;
    }

    if (!backgroundImage) return undefined;

    let cancelled = false;
    let revokedObjectUrl = false;

    // Load image via HTMLImageElement, then create texture from it
    const img = new Image();
    img.onload = () => {
      if (cancelled || !appRef.current) return;

      const texture = Texture.from(img);
      const sprite = new Sprite(texture);
      sprite.anchor.set(0, 0);
      sprite.alpha = 0.5;
      bgSpriteRef.current = sprite;
      appRef.current.stage.addChildAt(sprite, 0);

      // Apply transform immediately
      if (backgroundSize) {
        const t = computeTransform(
          appRef.current.screen.width,
          appRef.current.screen.height,
          backgroundSize.x,
          backgroundSize.y
        );
        sprite.position.set(t.offsetX, t.offsetY);
        sprite.scale.set(t.scale);
      }

      if (!revokedObjectUrl && backgroundImage.startsWith('blob:')) {
        URL.revokeObjectURL(backgroundImage);
        revokedObjectUrl = true;
      }

      // Ensure strip container is on top
      if (stripContainerRef.current) {
        appRef.current.stage.setChildIndex(
          stripContainerRef.current,
          appRef.current.stage.children.length - 1
        );
      }

      if (previewLineRef.current) {
        appRef.current.stage.setChildIndex(
          previewLineRef.current,
          appRef.current.stage.children.length - 1
        );
      }

      if (selectionBoxRef.current) {
        appRef.current.stage.setChildIndex(
          selectionBoxRef.current,
          appRef.current.stage.children.length - 1
        );
      }
    };
    img.src = backgroundImage;

    return () => {
      cancelled = true;
      if (!revokedObjectUrl && backgroundImage.startsWith('blob:')) {
        URL.revokeObjectURL(backgroundImage);
      }
    };
  }, [backgroundImage, isReady, backgroundSize]);

  // Update background transform
  useEffect(() => {
    if (bgSpriteRef.current) {
      const t = transform();
      bgSpriteRef.current.position.set(t.offsetX, t.offsetY);
      bgSpriteRef.current.scale.set(t.scale);
    }
  }, [transform, backgroundSize]);

  // Render loop for strips
  useEffect(() => {
    const app = appRef.current;
    const stripContainer = stripContainerRef.current;
    const glowTexture = glowTextureRef.current;
    const previewLine = previewLineRef.current;
    const selectionBox = selectionBoxRef.current;

    if (!app || !stripContainer || !glowTexture || !selectionBox || !previewLine || !isReady) return;

    const ticker = () => {
      // Safety check - app might be destroyed
      if (!appRef.current || !stripContainerRef.current) return;

      const t = transform();
      const timeSeconds = performance.now() / 1000;
      const features = useRealtimeStore.getState().features;
      const pulseValue = useRealtimeStore.getState().pulseValue;
      const pool = spritePoolRef.current;
      const currentStripContainer = stripContainerRef.current;
      const currentPreviewLine = previewLineRef.current;
      const currentSelectionBox = selectionBoxRef.current;

      // Track which strip IDs we've seen
      const activeIds = new Set<string>();
      let selectionRect:
        | { midX: number; midY: number; width: number; height: number; angle: number }
        | null = null;

      if (currentPreviewLine) {
        currentPreviewLine.clear();
      }

      for (const strip of strips) {
        activeIds.add(strip.id);

        // Get fixture state (enabled + effect) from scene blending
        const fixtureState = blendedEffects.get(strip.id);
        const effect = fixtureState?.effect ?? strip.effect;
        const enabledAlpha = fixtureState?.enabledAlpha ?? (strip.enabled ? 1 : 0);
        const previousEffectType = lastEffectTypeRef.current.get(strip.id);

        if (previousEffectType !== effect.type) {
          scannerStatesRef.current.delete(strip.id);
          sparkleStatesRef.current.delete(strip.id);
          lastEffectTypeRef.current.set(strip.id, effect.type);
        }

        // Skip completely disabled fixtures (no alpha)
        if (enabledAlpha <= 0) {
          // Hide any existing sprites for this strip
          const sprites = spritePoolRef.current.get(strip.id);
          if (sprites) {
            for (const sprite of sprites) {
              sprite.visible = false;
            }
          }
          continue;
        }

        // --- Prepare stateful patterns (once per strip per frame) ---
        const patternCtx = legacyToPatternContext(features, pulseValue, timeSeconds);
        const stripCtx = createStripContext(patternCtx, strip.id, strip.ledCount);

        if (effect.type === 'scannerTrail') {
          const prev = scannerStatesRef.current.get(strip.id)
            ?? createScannerTrailState(strip.ledCount);
          const next = prepareScannerTrail(effect as Parameters<typeof prepareScannerTrail>[0], stripCtx, prev);
          scannerStatesRef.current.set(strip.id, next);
        } else if (effect.type === 'sparkle') {
          const prev = sparkleStatesRef.current.get(strip.id)
            ?? createSparkleState(strip.ledCount);
          const next = prepareSparkle(effect as Parameters<typeof prepareSparkle>[0], stripCtx, prev);
          sparkleStatesRef.current.set(strip.id, next);
        }

        if (strip.ledCount === 0 && currentPreviewLine) {
          const startScreen = imageToScreen(strip.start, t);
          const endScreen = imageToScreen(strip.end, t);
          const width = Math.max(2, 2 * t.scale);

          currentPreviewLine.moveTo(startScreen.x, startScreen.y);
          currentPreviewLine.lineTo(endScreen.x, endScreen.y);
          currentPreviewLine.stroke({ width, color: 0x8ab6ff, alpha: 0.9 });
        }

        // Get or create sprite array for this strip
        let sprites = pool.get(strip.id);
        if (!sprites) {
          sprites = [];
          pool.set(strip.id, sprites);
        }

        const ledPositions = computeLedPositions(strip);

        // Adjust sprite count
        while (sprites.length > ledPositions.length) {
          const sprite = sprites.pop()!;
          currentStripContainer.removeChild(sprite);
          sprite.destroy();
        }

        while (sprites.length < ledPositions.length) {
          const sprite = createLedSprite(glowTexture, strip.ledSize);
          sprites.push(sprite);
          currentStripContainer.addChild(sprite);
        }

        // Update sprites
        const isSelected = strip.id === selectedStripId;

        if (isSelected) {
          const startScreen = imageToScreen(strip.start, t);
          const endScreen = imageToScreen(strip.end, t);
          const dx = endScreen.x - startScreen.x;
          const dy = endScreen.y - startScreen.y;
          const length = Math.hypot(dx, dy);

          if (length > 0.001) {
            const midX = (startScreen.x + endScreen.x) / 2;
            const midY = (startScreen.y + endScreen.y) / 2;
            const baseThickness = strip.ledSize * t.scale;
            const padding = Math.max(8, baseThickness * 0.6);
            const width = length + padding * 2;
            const height = Math.max(baseThickness + padding, baseThickness * 1.6);
            const angle = Math.atan2(dy, dx);

            selectionRect = { midX, midY, width, height, angle };
          }
        }

        for (let i = 0; i < ledPositions.length; i++) {
          const sprite = sprites[i];
          const led = ledPositions[i];
          if (!sprite || !led) continue;

          // Make sure sprite is visible (may have been hidden when disabled)
          sprite.visible = true;

          const screenPos = imageToScreen(led.position, t);
          sprite.position.set(screenPos.x, screenPos.y);
          sprite.width = strip.ledSize * t.scale;
          sprite.height = strip.ledSize * t.scale;

          // --- Compute per-LED output via core/patterns ---
          const ledCtx = createLedContext(patternCtx, led.index, strip.ledCount);
          let effectOutput: LedOutput;

          if (effect.type === 'scannerTrail') {
            const state = scannerStatesRef.current.get(strip.id)
              ?? createScannerTrailState(strip.ledCount);
            effectOutput = scannerTrailPattern(
              effect as Parameters<typeof scannerTrailPattern>[0],
              ledCtx,
              state
            );
          } else if (effect.type === 'sparkle') {
            const state = sparkleStatesRef.current.get(strip.id)
              ?? createSparkleState(strip.ledCount);
            effectOutput = sparklePattern(
              effect as Parameters<typeof sparklePattern>[0],
              ledCtx,
              state
            );
          } else {
            const patternFn = PATTERN_REGISTRY[(effect as EffectConfig).type];
            if (patternFn) {
              effectOutput = patternFn(effect as EffectConfig, ledCtx);
            } else {
              // Unknown effect type — render config color at full brightness
              effectOutput = { tint: effect.color, alpha: 1.0 };
            }
          }

          sprite.tint = applyGlobalColor(effectOutput.tint, globalBrightness, globalGamma);
          let spriteAlpha = clamp01(
            Math.pow(effectOutput.alpha, globalGamma) * globalBrightness
          );

          // Apply fixture enabled alpha for smooth fade in/out during transitions
          spriteAlpha *= enabledAlpha;

          if (isSelected) {
            spriteAlpha = Math.min(1, spriteAlpha + 0.15);
          }

          sprite.alpha = spriteAlpha;
        }
      }

      if (currentSelectionBox) {
        currentSelectionBox.clear();
        currentSelectionBox.position.set(0, 0);
        currentSelectionBox.rotation = 0;
        if (selectionRect) {
          currentSelectionBox.position.set(selectionRect.midX, selectionRect.midY);
          currentSelectionBox.rotation = selectionRect.angle;

          const x = -selectionRect.width / 2;
          const y = -selectionRect.height / 2;

          currentSelectionBox
            .rect(x, y, selectionRect.width, selectionRect.height)
            .stroke({ width: 10, color: 0x00c8ff, alpha: 0.25 });
          currentSelectionBox
            .rect(x, y, selectionRect.width, selectionRect.height)
            .stroke({ width: 4, color: 0x00c8ff, alpha: 1 });
        }
      }

      // Clean up removed strips
      for (const [id, sprites] of pool.entries()) {
        if (!activeIds.has(id)) {
          for (const sprite of sprites) {
            currentStripContainer.removeChild(sprite);
            sprite.destroy();
          }
          sparkleStatesRef.current.delete(id);
          scannerStatesRef.current.delete(id);
          lastEffectTypeRef.current.delete(id);
          pool.delete(id);
        }
      }
    };

    app.ticker.add(ticker);

    return () => {
      if (app && app.ticker) {
        app.ticker.remove(ticker);
      }
    };
  }, [strips, selectedStripId, transform, isReady, blendedEffects, globalBrightness, globalGamma]);

  // Pointer events
  const handlePointerDownEvent = useCallback(
    (e: React.PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const screenPos = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };

      handlePointerDown(screenPos, transform(), editorMode);
    },
    [transform, editorMode]
  );

  const handlePointerMoveEvent = useCallback(
    (e: React.PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const screenPos = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };

      handlePointerMove(screenPos, transform(), e.shiftKey);
    },
    [transform]
  );

  const handlePointerUpEvent = useCallback(() => {
    handlePointerUp();
  }, []);

  return (
    <div
      ref={containerRef}
      className="pixi-stage absolute inset-0"
      onPointerDown={handlePointerDownEvent}
      onPointerMove={handlePointerMoveEvent}
      onPointerUp={handlePointerUpEvent}
      onPointerLeave={handlePointerUpEvent}
      style={{
        cursor: editorMode === 'add' ? 'crosshair' : 'default',
      }}
    />
  );
}
