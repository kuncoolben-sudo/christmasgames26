import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface SceneErrorBoundaryProps {
  fallback: ReactNode;
  onError: (error: Error) => void;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * A crash inside the 3D scene (GPU driver, WebGL context creation, a bug in a future scene) must never take the whole
 * projector screen down: show the static fallback and keep the HUD running.
 */
export class SceneErrorBoundary extends Component<SceneErrorBoundaryProps, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('3D scene crashed', error.message, info.componentStack);
    this.props.onError(error);
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
