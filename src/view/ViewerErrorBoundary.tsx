import { Component, type ErrorInfo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ViewerI18nProvider } from "@/features/viewer/i18n/viewerI18n";
import type { StructuraViewError } from "./diagramCheck";

function ErrorCard({ error }: { error: StructuraViewError }) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      data-testid="structura-view-error"
      className="flex h-full w-full flex-col items-center justify-center gap-1 p-6 text-center"
    >
      <p className="text-sm font-semibold">{t("viewerLibrary.error.title")}</p>
      <p className="text-xs text-muted-foreground">
        {error.kind === "invalid-diagram"
          ? t("viewerLibrary.error.invalid", { reason: error.message })
          : t("viewerLibrary.error.render")}
      </p>
    </div>
  );
}

/** The message a host sees instead of a blank box: in the viewer's own language. */
export function ViewerErrorMessage({
  error,
  locale,
}: {
  error: StructuraViewError;
  locale?: string | undefined;
}) {
  return (
    <ViewerI18nProvider locale={locale}>
      <ErrorCard error={error} />
    </ViewerI18nProvider>
  );
}

interface BoundaryProps {
  /** A new value clears a caught error: the host passed something else to draw. */
  resetKey: unknown;
  locale?: string | undefined;
  onError?: ((error: StructuraViewError) => void) | undefined;
  children: ReactNode;
}

interface BoundaryState {
  error: StructuraViewError | null;
  resetKey: unknown;
}

/** Whatever throws while drawing becomes `onError` and a message, never a blank page host-side. */
export class ViewerErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(cause: unknown): Partial<BoundaryState> {
    return {
      error: {
        kind: "render",
        message: cause instanceof Error ? cause.message : String(cause),
        cause,
      },
    };
  }

  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: BoundaryState,
  ): Partial<BoundaryState> | null {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey };
  }

  componentDidCatch(_cause: unknown, _info: ErrorInfo): void {
    if (this.state.error) this.props.onError?.(this.state.error);
  }

  render(): ReactNode {
    return this.state.error ? (
      <ViewerErrorMessage error={this.state.error} locale={this.props.locale} />
    ) : (
      this.props.children
    );
  }
}
