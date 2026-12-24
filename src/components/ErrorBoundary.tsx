import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Kutilmagan xatolik yuz berdi.",
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('App ErrorBoundary caught error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen casebook-room-bg flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-[24px] paper-surface border border-[#d5c1a4] shadow-2xl p-7 text-[#2c1d14] text-center">
            <h1 className="font-display text-2xl font-black text-[#b02a20]">
              Xatolik yuz berdi
            </h1>
            <p className="text-sm text-[#6e523d] mt-2 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-5 py-2.5 rounded-xl bg-[#4f46b5] text-white font-bold text-sm cursor-pointer"
            >
              Sahifani yangilash
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
