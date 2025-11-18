/**
 * OllamaCorsHelp - Platform-specific instructions for configuring OLLAMA_ORIGINS
 *
 * Shows detailed setup instructions for Windows, macOS, and Linux to resolve
 * CORS errors when connecting to Ollama from the browser.
 */

import { useState } from 'react'
import { Alert, AlertDescription } from '@lama/ui'
import { Button } from '@lama/ui'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@lama/ui'
import {
  AlertCircle,
  CheckCircle,
  Copy,
  Terminal,
  ExternalLink,
  ChevronDown,
  ChevronRight
} from 'lucide-react'

interface OllamaCorsHelpProps {
  onRetry?: () => void
  showRetry?: boolean
}

export function OllamaCorsHelp({ onRetry, showRetry = true }: OllamaCorsHelpProps) {
  const [copiedCommand, setCopiedCommand] = useState<string | null>(null)
  const [expandedPlatform, setExpandedPlatform] = useState<string | null>('windows') // Default to Windows expanded

  const copyToClipboard = (text: string, commandId: string) => {
    navigator.clipboard.writeText(text)
    setCopiedCommand(commandId)
    setTimeout(() => setCopiedCommand(null), 2000)
  }

  const togglePlatform = (platform: string) => {
    setExpandedPlatform(expandedPlatform === platform ? null : platform)
  }

  return (
    <Card className="border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950">
      <CardHeader>
        <div className="flex items-start space-x-3">
          <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5" />
          <div className="flex-1">
            <CardTitle className="text-lg text-amber-900 dark:text-amber-100">
              CORS Configuration Required
            </CardTitle>
            <CardDescription className="text-amber-700 dark:text-amber-300">
              Ollama needs to allow browser connections. Configure the <code className="px-1 py-0.5 bg-amber-200 dark:bg-amber-900 rounded text-xs">OLLAMA_ORIGINS</code> environment variable.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* What is CORS explanation */}
        <Alert className="bg-amber-100 dark:bg-amber-900 border-amber-300 dark:border-amber-700">
          <AlertDescription className="text-sm text-amber-900 dark:text-amber-100">
            <strong>What's happening?</strong> Your browser blocks requests to Ollama for security (CORS policy).
            Setting <code className="px-1 py-0.5 bg-amber-200 dark:bg-amber-800 rounded text-xs">OLLAMA_ORIGINS</code> tells
            Ollama to allow connections from this web app.
          </AlertDescription>
        </Alert>

        {/* Platform-specific instructions */}
        <div className="space-y-2">
          {/* Windows */}
          <Card className="border">
            <CardContent className="p-4">
              <div
                className="flex items-center justify-between cursor-pointer"
                onClick={() => togglePlatform('windows')}
              >
                <div className="flex items-center space-x-3">
                  <Terminal className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  <span className="font-medium">Windows</span>
                </div>
                {expandedPlatform === 'windows' ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )}
              </div>

              {expandedPlatform === 'windows' && (
                <div className="mt-4 space-y-4" onClick={(e) => e.stopPropagation()}>
                  <div>
                    <p className="text-sm font-medium mb-2">Option 1: PowerShell (Recommended - System-wide)</p>
                    <ol className="text-sm space-y-2 list-decimal list-inside text-muted-foreground">
                      <li>Open PowerShell <strong>as Administrator</strong> (right-click → Run as administrator)</li>
                      <li>Run this command:</li>
                    </ol>
                    <div className="mt-2 relative">
                      <pre className="bg-muted p-3 rounded-md text-xs overflow-x-auto">
                        <code>[System.Environment]::SetEnvironmentVariable('OLLAMA_ORIGINS', 'http://localhost:*', 'Machine')</code>
                      </pre>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="absolute top-2 right-2"
                        onClick={() => copyToClipboard(
                          "[System.Environment]::SetEnvironmentVariable('OLLAMA_ORIGINS', 'http://localhost:*', 'Machine')",
                          'windows-ps'
                        )}
                      >
                        {copiedCommand === 'windows-ps' ? (
                          <CheckCircle className="h-3 w-3 text-green-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </Button>
                    </div>
                    <ol start={3} className="text-sm space-y-2 list-decimal list-inside text-muted-foreground mt-2">
                      <li><strong>Restart Ollama</strong> (close and reopen the Ollama app)</li>
                      <li>Click "Test Again" below</li>
                    </ol>
                  </div>

                  <div>
                    <p className="text-sm font-medium mb-2">Option 2: Command Prompt (Alternative)</p>
                    <ol className="text-sm space-y-2 list-decimal list-inside text-muted-foreground">
                      <li>Open Command Prompt <strong>as Administrator</strong></li>
                      <li>Run this command:</li>
                    </ol>
                    <div className="mt-2 relative">
                      <pre className="bg-muted p-3 rounded-md text-xs overflow-x-auto">
                        <code>setx OLLAMA_ORIGINS "http://localhost:*" /M</code>
                      </pre>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="absolute top-2 right-2"
                        onClick={() => copyToClipboard(
                          'setx OLLAMA_ORIGINS "http://localhost:*" /M',
                          'windows-cmd'
                        )}
                      >
                        {copiedCommand === 'windows-cmd' ? (
                          <CheckCircle className="h-3 w-3 text-green-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </Button>
                    </div>
                    <ol start={3} className="text-sm space-y-2 list-decimal list-inside text-muted-foreground mt-2">
                      <li><strong>Restart Ollama</strong></li>
                      <li>Click "Test Again" below</li>
                    </ol>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* macOS */}
          <Card className="border">
            <CardContent className="p-4">
              <div
                className="flex items-center justify-between cursor-pointer"
                onClick={() => togglePlatform('macos')}
              >
                <div className="flex items-center space-x-3">
                  <Terminal className="h-5 w-5 text-gray-600 dark:text-gray-400" />
                  <span className="font-medium">macOS</span>
                </div>
                {expandedPlatform === 'macos' ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )}
              </div>

              {expandedPlatform === 'macos' && (
                <div className="mt-4 space-y-4" onClick={(e) => e.stopPropagation()}>
                  <ol className="text-sm space-y-2 list-decimal list-inside text-muted-foreground">
                    <li>Open Terminal</li>
                    <li>Run this command to edit your shell profile:</li>
                  </ol>
                  <div className="mt-2 relative">
                    <pre className="bg-muted p-3 rounded-md text-xs overflow-x-auto">
                      <code>echo 'export OLLAMA_ORIGINS="http://localhost:*"' &gt;&gt; ~/.zshrc</code>
                    </pre>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="absolute top-2 right-2"
                      onClick={() => copyToClipboard(
                        'echo \'export OLLAMA_ORIGINS="http://localhost:*"\' >> ~/.zshrc',
                        'macos-zsh'
                      )}
                    >
                      {copiedCommand === 'macos-zsh' ? (
                        <CheckCircle className="h-3 w-3 text-green-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </Button>
                  </div>
                  <ol start={3} className="text-sm space-y-2 list-decimal list-inside text-muted-foreground mt-2">
                    <li>Reload your shell:</li>
                  </ol>
                  <div className="mt-2 relative">
                    <pre className="bg-muted p-3 rounded-md text-xs overflow-x-auto">
                      <code>source ~/.zshrc</code>
                    </pre>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="absolute top-2 right-2"
                      onClick={() => copyToClipboard('source ~/.zshrc', 'macos-source')}
                    >
                      {copiedCommand === 'macos-source' ? (
                        <CheckCircle className="h-3 w-3 text-green-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </Button>
                  </div>
                  <ol start={4} className="text-sm space-y-2 list-decimal list-inside text-muted-foreground mt-2">
                    <li><strong>Restart Ollama</strong> (quit and reopen the app)</li>
                    <li>Click "Test Again" below</li>
                  </ol>
                  <p className="text-xs text-muted-foreground mt-2">
                    Note: If using bash, replace <code className="px-1 py-0.5 bg-muted rounded">.zshrc</code> with <code className="px-1 py-0.5 bg-muted rounded">.bash_profile</code>
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Linux */}
          <Card className="border">
            <CardContent className="p-4">
              <div
                className="flex items-center justify-between cursor-pointer"
                onClick={() => togglePlatform('linux')}
              >
                <div className="flex items-center space-x-3">
                  <Terminal className="h-5 w-5 text-orange-600 dark:text-orange-400" />
                  <span className="font-medium">Linux</span>
                </div>
                {expandedPlatform === 'linux' ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )}
              </div>

              {expandedPlatform === 'linux' && (
                <div className="mt-4 space-y-4" onClick={(e) => e.stopPropagation()}>
                  <ol className="text-sm space-y-2 list-decimal list-inside text-muted-foreground">
                    <li>Open Terminal</li>
                    <li>Edit your shell profile (usually <code className="px-1 py-0.5 bg-muted rounded">~/.bashrc</code>):</li>
                  </ol>
                  <div className="mt-2 relative">
                    <pre className="bg-muted p-3 rounded-md text-xs overflow-x-auto">
                      <code>echo 'export OLLAMA_ORIGINS="http://localhost:*"' &gt;&gt; ~/.bashrc</code>
                    </pre>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="absolute top-2 right-2"
                      onClick={() => copyToClipboard(
                        'echo \'export OLLAMA_ORIGINS="http://localhost:*"\' >> ~/.bashrc',
                        'linux-bash'
                      )}
                    >
                      {copiedCommand === 'linux-bash' ? (
                        <CheckCircle className="h-3 w-3 text-green-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </Button>
                  </div>
                  <ol start={3} className="text-sm space-y-2 list-decimal list-inside text-muted-foreground mt-2">
                    <li>Reload your shell:</li>
                  </ol>
                  <div className="mt-2 relative">
                    <pre className="bg-muted p-3 rounded-md text-xs overflow-x-auto">
                      <code>source ~/.bashrc</code>
                    </pre>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="absolute top-2 right-2"
                      onClick={() => copyToClipboard('source ~/.bashrc', 'linux-source')}
                    >
                      {copiedCommand === 'linux-source' ? (
                        <CheckCircle className="h-3 w-3 text-green-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </Button>
                  </div>
                  <ol start={4} className="text-sm space-y-2 list-decimal list-inside text-muted-foreground mt-2">
                    <li><strong>Restart Ollama</strong> (if running as service: <code className="px-1 py-0.5 bg-muted rounded">systemctl restart ollama</code>)</li>
                    <li>Click "Test Again" below</li>
                  </ol>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Test again button */}
        {showRetry && onRetry && (
          <div className="flex items-center justify-between pt-4 border-t">
            <p className="text-sm text-muted-foreground">
              After configuring and restarting Ollama, test the connection again.
            </p>
            <Button onClick={onRetry} variant="default">
              Test Again
            </Button>
          </div>
        )}

        {/* Additional help */}
        <Alert className="bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800">
          <AlertDescription className="text-sm">
            <div className="flex items-center justify-between">
              <span>Need more help? Check Ollama's official documentation.</span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => window.open('https://github.com/ollama/ollama/blob/main/docs/faq.md#how-do-i-configure-ollama-server', '_blank')}
              >
                <ExternalLink className="h-3 w-3 mr-1" />
                View Docs
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  )
}
