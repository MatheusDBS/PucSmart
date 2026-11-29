import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button, Card } from './ui'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Ocorreu um erro inesperado ao exibir esta tela.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erro capturado pelo ErrorBoundary:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-10 max-w-lg px-4">
          <Card className="space-y-4 p-6 text-center">
            <h1 className="text-lg font-semibold text-ink">Não foi possível exibir esta tela</h1>
            <p className="text-sm text-muted">
              Ocorreu uma falha inesperada ao renderizar os dados. Tente recarregar ou voltar para os simulados.
            </p>
            {this.state.message && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{this.state.message}</p>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => this.setState({ hasError: false, message: '' })}>
                Tentar novamente
              </Button>
              <Button variant="outline" onClick={() => window.location.assign('/')}>
                Voltar ao início
              </Button>
            </div>
          </Card>
        </div>
      )
    }
    return this.props.children
  }
}
