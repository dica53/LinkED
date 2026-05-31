import { Sprite, Texture } from 'pixi.js';
import { useEffect, useRef } from 'react';
import { Transform } from './coord';

interface BackgroundSpriteProps {
  imageUrl: string | null;
  transform: Transform;
  onSpriteReady: (sprite: Sprite | null) => void;
}

export function useBackgroundSprite({
  imageUrl,
  transform,
  onSpriteReady,
}: BackgroundSpriteProps): Sprite | null {
  const spriteRef = useRef<Sprite | null>(null);

  useEffect(() => {
    if (!imageUrl) {
      if (spriteRef.current) {
        spriteRef.current.destroy();
        spriteRef.current = null;
      }
      onSpriteReady(null);
      return;
    }

    const texture = Texture.from(imageUrl);
    const sprite = new Sprite(texture);
    sprite.anchor.set(0, 0);
    sprite.alpha = 0.5;
    spriteRef.current = sprite;
    onSpriteReady(sprite);

    return () => {
      sprite.destroy();
      spriteRef.current = null;
    };
  }, [imageUrl]);

  // Update transform
  useEffect(() => {
    if (spriteRef.current) {
      spriteRef.current.position.set(transform.offsetX, transform.offsetY);
      spriteRef.current.scale.set(transform.scale);
    }
  }, [transform]);

  return spriteRef.current;
}
