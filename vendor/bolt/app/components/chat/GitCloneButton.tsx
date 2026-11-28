import type { UIMessage } from 'ai';
import { GitBranch, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Button } from '~/components/ui/Button';
import { LoadingOverlay } from '~/components/ui/LoadingOverlay';
import { GIT_PROVIDERS, GIT_PROVIDER_IDS, isGitProviderId, type GitProviderId } from '~/lib/common/gitProviders';
import type { IChatMetadata } from '~/lib/persistence/db';
import { createMessage } from '~/lib/persistence/messageMigration';
import {
  deleteGitCredential,
  fetchGitStatuses,
  saveGitCredential,
  cloneGitRepository,
  type GitCloneResult,
  type GitProviderStatus,
} from '~/lib/services/gitApi';
import { classNames } from '~/utils/classNames';
import { generateId } from '~/utils/fileUtils';
import { detectProjectCommands, createCommandsMessage, escapeBoltTags } from '~/utils/projectCommands';

interface GitCloneButtonProps {
  className?: string;
  importChat?: (description: string, messages: UIMessage[], metadata?: IChatMetadata) => Promise<void>;
}

/** Import public or private repositories without keeping the user's token in the renderer. */
export default function GitCloneButton({ importChat, className }: GitCloneButtonProps) {
  const [loading, setLoading] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<GitProviderId>('github');
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('');
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [statuses, setStatuses] = useState<GitProviderStatus[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isDialogOpen) {
      return;
    }

    fetchGitStatuses()
      .then(setStatuses)
      .catch((statusError: unknown) => {
        setError(statusError instanceof Error ? statusError.message : 'Git connector status is unavailable.');
      });
  }, [isDialogOpen]);

  const status = statuses.find((entry) => entry.provider === selectedProvider);
  const definition = GIT_PROVIDERS[selectedProvider];

  const handleSaveToken = async () => {
    setLoading(true);
    setError(null);

    try {
      const next = await saveGitCredential(selectedProvider, token, username || undefined);
      setStatuses((current) => current.map((entry) => (entry.provider === next.provider ? next : entry)));
      setToken('');
      setUsername('');
      toast.success(`${definition.label} token saved in the encrypted Apex vault.`);
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Apex could not save that token.';
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveToken = async () => {
    setLoading(true);
    setError(null);

    try {
      const next = await deleteGitCredential(selectedProvider);
      setStatuses((current) => current.map((entry) => (entry.provider === next.provider ? next : entry)));
      toast.success(`${definition.label} token removed.`);
    } catch (removeError) {
      const message = removeError instanceof Error ? removeError.message : 'Apex could not remove that token.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleClone = async () => {
    setLoading(true);
    setError(null);
    setIsDialogOpen(false);

    try {
      const result: GitCloneResult = await cloneGitRepository({
        repoUrl,
        ...(branch.trim() ? { branch: branch.trim() } : {}),
      });

      if (!importChat) {
        return;
      }

      const skipped = [...result.skipped];
      const fileContents = result.files;

      if (fileContents.length === 0) {
        throw new Error('Apex found no reviewable text files in that repository.');
      }

      const commands = await detectProjectCommands(fileContents);
      const commandsMessage = createCommandsMessage(commands);

      const filesMessage = createMessage({
        role: 'assistant',
        id: generateId(),
        text: `Cloning ${result.webUrl} into the Apex workbench${result.branch ? ` from ${result.branch}` : ''}.\n${
          skipped.length > 0
            ? `\nSkipped files (${skipped.length}):\n${skipped.map((file) => `- ${file}`).join('\n')}\n`
            : ''
        }\n<boltArtifact id="imported-files" title="Git Cloned Files" type="bundled">\n${fileContents
          .map(
            (file) =>
              `<boltAction type="file" filePath="${file.path}">\n${escapeBoltTags(file.content)}\n</boltAction>`,
          )
          .join('\n')}\n</boltArtifact>`,
      }) as UIMessage;

      const messages: UIMessage[] = [filesMessage];

      if (commandsMessage) {
        messages.push(commandsMessage);
      }

      const metadata: IChatMetadata = {
        gitUrl: result.cloneUrl,
        ...(result.branch ? { gitBranch: result.branch } : {}),
      };

      await importChat(`Git Project: ${result.repo}`, messages, metadata);
      setRepoUrl('');
      setBranch('');
    } catch (cloneError) {
      const message = cloneError instanceof Error ? cloneError.message : 'Failed to import repository.';
      setError(message);
      toast.error(message);
      setIsDialogOpen(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button
        onClick={() => {
          setSelectedProvider('github');
          setError(null);
          setIsDialogOpen(true);
        }}
        title="Clone a public or private repository"
        variant="default"
        size="lg"
        className={classNames(
          'gap-2 bg-bolt-elements-background-depth-1',
          'text-bolt-elements-textPrimary',
          'hover:bg-bolt-elements-background-depth-2',
          'border border-bolt-elements-borderColor',
          'h-10 px-4 py-2 min-w-[120px] justify-center',
          'transition-all duration-200 ease-in-out',
          className,
        )}
        disabled={loading}
      >
        <GitBranch className="w-4 h-4" />
        Clone a repo
      </Button>

      {isDialogOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 shadow-2xl">
            <div className="flex items-center justify-between border-b border-bolt-elements-borderColor p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-500/15">
                  <GitBranch className="h-5 w-5 text-indigo-400" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-bolt-elements-textPrimary">Clone a repository</h3>
                  <p className="text-xs text-bolt-elements-textSecondary">
                    Public repos work immediately. Private repos use your own encrypted token.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close repository import"
                onClick={() => setIsDialogOpen(false)}
                className="rounded-lg p-2 text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-2 hover:text-bolt-elements-textPrimary"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <label className="mb-2 block text-xs font-medium text-bolt-elements-textSecondary">Provider</label>
                <div className="grid grid-cols-3 gap-2">
                  {GIT_PROVIDER_IDS.filter(isGitProviderId).map((provider) => (
                    <button
                      key={provider}
                      type="button"
                      onClick={() => {
                        setSelectedProvider(provider);
                        setError(null);
                      }}
                      className={classNames(
                        'rounded-lg border px-3 py-2 text-xs font-medium transition-colors',
                        provider === selectedProvider
                          ? 'border-indigo-500 bg-indigo-500/10 text-bolt-elements-textPrimary'
                          : 'border-bolt-elements-borderColor text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-2',
                      )}
                    >
                      {GIT_PROVIDERS[provider].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                <div>
                  <label
                    htmlFor="apex-git-url"
                    className="mb-1 block text-xs font-medium text-bolt-elements-textSecondary"
                  >
                    Repository URL
                  </label>
                  <input
                    id="apex-git-url"
                    value={repoUrl}
                    onChange={(event) => setRepoUrl(event.target.value)}
                    placeholder={`https://${definition.host}/owner/repo`}
                    className="w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-3 py-2 text-xs text-bolt-elements-textPrimary outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="apex-git-branch"
                    className="mb-1 block text-xs font-medium text-bolt-elements-textSecondary"
                  >
                    Branch (optional)
                  </label>
                  <input
                    id="apex-git-branch"
                    value={branch}
                    onChange={(event) => setBranch(event.target.value)}
                    placeholder="main"
                    className="w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-3 py-2 text-xs text-bolt-elements-textPrimary outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs text-bolt-elements-textSecondary">
                    {status?.configured
                      ? `${definition.label} token: ${status.maskedToken ?? 'configured'}`
                      : `No ${definition.label} token saved. Public repos still work.`}
                  </div>
                  {status?.configured && (
                    <button
                      type="button"
                      onClick={handleRemoveToken}
                      disabled={loading}
                      className="text-[11px] text-bolt-elements-textTertiary hover:text-bolt-elements-textPrimary disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <input
                    type="password"
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    placeholder={definition.tokenHint}
                    aria-label={`${definition.label} access token`}
                    className="w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-3 py-2 text-xs text-bolt-elements-textPrimary outline-none focus:border-indigo-500"
                  />
                  <input
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder={
                      selectedProvider === 'bitbucket' ? 'Bitbucket username (app password)' : 'Username (optional)'
                    }
                    aria-label="Repository username"
                    className="w-full rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-3 py-2 text-xs text-bolt-elements-textPrimary outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <a
                    href={definition.docsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-indigo-400 hover:underline"
                  >
                    Where to create a token ↗
                  </a>
                  <button
                    type="button"
                    onClick={handleSaveToken}
                    disabled={loading || token.trim().length === 0}
                    className="rounded-md border border-bolt-elements-borderColor px-3 py-1.5 text-[11px] font-medium text-bolt-elements-textPrimary hover:bg-bolt-elements-background-depth-3 disabled:opacity-50"
                  >
                    Save encrypted token
                  </button>
                </div>
              </div>

              {error && <p className="text-xs text-red-400">{error}</p>}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsDialogOpen(false)}
                  className="rounded-lg border border-bolt-elements-borderColor px-4 py-2 text-xs text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-2"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleClone}
                  disabled={loading || repoUrl.trim().length === 0}
                  className="rounded-lg bg-[linear-gradient(100deg,#7c3aed_0%,#4f46e5_55%,#0ea5e9_100%)] px-4 py-2 text-xs font-semibold text-white shadow-[0_8px_24px_rgba(99,102,241,0.3)] disabled:opacity-50"
                >
                  Clone into Apex
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {loading && <LoadingOverlay message="Please wait while Apex clones the repository..." />}
    </>
  );
}
