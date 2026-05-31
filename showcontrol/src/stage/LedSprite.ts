import { Graphics, RenderTexture, Sprite, Application, Container } from 'pixi.js';

// Don't cache globally - each app instance needs its own texture
export function createGlowTexture(app: Application): RenderTexture {
  const size = 64;

  // Create a temporary container to hold the graphics
  const tempContainer = new Container();
  const graphics = new Graphics();
  tempContainer.addChild(graphics);

  // Create radial gradient effect with concentric circles
  const steps = 16;
  for (let i = steps; i >= 0; i--) {
    const ratio = i / steps;
    const radius = (size / 2) * ratio;
    const alpha = 1 - ratio;

    graphics.circle(size / 2, size / 2, radius);
    graphics.fill({ color: 0xffffff, alpha: alpha * alpha });
  }

  // Render to texture
  const texture = RenderTexture.create({ width: size, height: size });
  app.renderer.render({ container: tempContainer, target: texture });

  // Clean up
  tempContainer.destroy({ children: true });

  return texture;
}

export function createLedSprite(texture: RenderTexture, size: number): Sprite {
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  sprite.width = size;
  sprite.height = size;
  return sprite;
}
