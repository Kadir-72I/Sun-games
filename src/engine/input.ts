/**
 * Cross-platform (Linux & Windows) desktop input manager.
 * Uses KeyboardEvent.code so physical WASD / Space / Shift / E positions work
 * identically regardless of Turkish-Q, Turkish-F, or US keyboard layouts.
 */
export class InputManager {
  private keysDown = new Set<string>();
  private keysPressed = new Set<string>();
  private mouseButtonsDown = new Set<number>();
  private mouseButtonsPressed = new Set<number>();

  mouseX = 0;
  mouseY = 0;
  mouseInside = false;

  private target: HTMLElement | null = null;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundBlur: () => void;

  constructor() {
    this.boundKeyDown = (e: KeyboardEvent) => {
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
      }
      if (!this.keysDown.has(e.code)) {
        this.keysPressed.add(e.code);
      }
      this.keysDown.add(e.code);
    };

    this.boundKeyUp = (e: KeyboardEvent) => {
      this.keysDown.delete(e.code);
    };

    this.boundMouseMove = (e: MouseEvent) => {
      if (!this.target) return;
      const rect = this.target.getBoundingClientRect();
      this.mouseX = e.clientX - rect.left;
      this.mouseY = e.clientY - rect.top;
      this.mouseInside = true;
    };

    this.boundMouseDown = (e: MouseEvent) => {
      if (!this.target) return;
      const rect = this.target.getBoundingClientRect();
      this.mouseX = e.clientX - rect.left;
      this.mouseY = e.clientY - rect.top;
      if (!this.mouseButtonsDown.has(e.button)) {
        this.mouseButtonsPressed.add(e.button);
      }
      this.mouseButtonsDown.add(e.button);
    };

    this.boundMouseUp = (e: MouseEvent) => {
      this.mouseButtonsDown.delete(e.button);
    };

    this.boundContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    this.boundBlur = () => {
      this.keysDown.clear();
      this.keysPressed.clear();
      this.mouseButtonsDown.clear();
      this.mouseButtonsPressed.clear();
    };
  }

  attach(element: HTMLElement): void {
    this.detach();
    this.target = element;
    window.addEventListener('keydown', this.boundKeyDown, { passive: false });
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    element.addEventListener('mousemove', this.boundMouseMove);
    element.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    element.addEventListener('contextmenu', this.boundContextMenu);
  }

  detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    window.removeEventListener('mouseup', this.boundMouseUp);
    if (this.target) {
      this.target.removeEventListener('mousemove', this.boundMouseMove);
      this.target.removeEventListener('mousedown', this.boundMouseDown);
      this.target.removeEventListener('contextmenu', this.boundContextMenu);
    }
    this.target = null;
    this.boundBlur();
  }

  isDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  wasPressed(code: string): boolean {
    return this.keysPressed.has(code);
  }

  isMouseDown(button = 0): boolean {
    return this.mouseButtonsDown.has(button);
  }

  wasMousePressed(button = 0): boolean {
    return this.mouseButtonsPressed.has(button);
  }

  getMoveVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) y -= 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) y += 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  endFrame(): void {
    this.keysPressed.clear();
    this.mouseButtonsPressed.clear();
  }
}
