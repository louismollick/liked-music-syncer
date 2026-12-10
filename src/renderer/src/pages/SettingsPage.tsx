import { ChevronDown, FolderOpen, LogIn, LogOut } from 'lucide-react'
import { hasGenreSource } from '../../../shared/ipc'
import { Artwork } from '../components/ui/Artwork'
import { Button } from '../components/ui/Button'
import { Menu } from '../components/ui/Chip'
import { Switch } from '../components/ui/Switch'
import { TextInput } from '../components/ui/TextInput'
import { useAcknowledge, useLibraryFolder, useSignIn } from '../lib/actions'
import { invoke } from '../lib/api'
import { useAppState } from '../lib/app-state'
import { useAction } from '../lib/notice'

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="pt-8 pb-1 text-[11px] uppercase tracking-wider text-zinc-500 border-b border-line">
      {children}
    </h2>
  )
}

function Row({
  label,
  help,
  children,
}: {
  label: string
  help?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[200px_1fr] gap-6 py-4 border-b border-line">
      <div>
        <div className="text-[13px]">{label}</div>
        {help && <div className="text-[11px] text-zinc-500 mt-0.5">{help}</div>}
      </div>
      <div className="flex items-center gap-2 min-w-0">{children}</div>
    </div>
  )
}

export function SettingsPage() {
  const { settings, session, spotify, updateSettings } = useAppState()
  const acknowledge = useAcknowledge()
  const youtubeSignIn = useSignIn('session:signIn')
  const spotifySignIn = useSignIn('spotify:signIn')
  const youtubeSignOut = useAction(() => invoke('session:signOut'))
  const spotifySignOut = useAction(() => invoke('spotify:signOut'))
  const switchAccount = useAction((id: string) =>
    invoke('session:selectAccount', id)
  )
  const folder = useLibraryFolder()
  const recheckLyrics = useAction(() => invoke('settings:recheckLyrics'))
  const recheckGenres = useAction(() => invoke('settings:recheckGenres'))
  if (!settings || !session) return null
  const account = session.accounts.find(
    (a) => a.id === session.selectedAccountId
  )
  const others = session.accounts.filter(
    (a) => a.id !== session.selectedAccountId
  )
  return (
    <div className="h-full overflow-y-auto scroll-thin">
      <div className="p-6 max-w-3xl">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

        <Heading>General</Heading>
        <Row label="Open at login">
          <Switch
            label="Open at login"
            checked={settings.openAtLogin}
            onChange={(v) => void updateSettings({ openAtLogin: v })}
          />
        </Row>

        <Heading>Accounts</Heading>
        <Row
          label="YouTube Music"
          help={
            session.state === 'signed_in'
              ? 'Signed in inside the app'
              : (session.message ?? 'Sign in to sync your liked songs')
          }
        >
          {account ? (
            <>
              <Artwork
                src={account.photoUrl}
                label={account.name}
                kind="artist"
                className="w-7 h-7"
              />
              <div className="min-w-0 mr-auto">
                <div className="text-[13px] truncate">{account.name}</div>
                {account.handle && (
                  <div className="text-[11px] text-zinc-500 truncate">
                    {account.handle}
                  </div>
                )}
              </div>
              {account.likedCount !== null && (
                <span className="text-[11px] text-zinc-500">
                  {account.likedCount.toLocaleString()} liked songs
                </span>
              )}
              {others.length > 0 && (
                <Menu
                  align="right"
                  sections={[
                    {
                      title: 'Switch to',
                      options: others.map((a) => ({
                        label: a.name,
                        hint: a.handle ?? undefined,
                        onSelect: () => void switchAccount.run(a.id),
                      })),
                    },
                  ]}
                  trigger={() => (
                    <Button pending={switchAccount.pending}>
                      Switch account <ChevronDown className="w-3.5 h-3.5" />
                    </Button>
                  )}
                />
              )}
              <Button
                icon={LogOut}
                pending={youtubeSignOut.pending}
                onClick={() => void youtubeSignOut.run()}
              >
                Sign out
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              icon={LogIn}
              pending={youtubeSignIn.pending}
              onClick={youtubeSignIn.onClick}
            >
              {youtubeSignIn.pending
                ? 'Waiting for sign-in…'
                : 'Sign in to YouTube Music'}
            </Button>
          )}
        </Row>

        <Row label="Spotify" help={spotify?.message ?? undefined}>
          {spotify?.state === 'checking' ? (
            <span className="text-[13px] text-zinc-400">
              Checking Spotify Account…
            </span>
          ) : spotify?.account ? (
            <>
              <div className="min-w-0 mr-auto">
                <div className="text-[13px] truncate">
                  {spotify.account.name}
                </div>
                {spotify.account.likedCount !== null && (
                  <div className="text-[11px] text-zinc-500">
                    {spotify.account.likedCount.toLocaleString()} liked songs
                  </div>
                )}
              </div>
              <Button
                icon={LogOut}
                pending={spotifySignOut.pending}
                onClick={() => void spotifySignOut.run()}
              >
                Sign out
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              icon={LogIn}
              pending={spotifySignIn.pending}
              onClick={spotifySignIn.onClick}
            >
              {spotifySignIn.pending
                ? 'Waiting for sign-in…'
                : 'Sign in to Spotify'}
            </Button>
          )}
        </Row>

        <Heading>Library</Heading>
        <Row label="Folder" help="Album Artist / Album / 01 Title.m4a">
          <TextInput
            value={settings.libraryFolder}
            placeholder="Choose a folder"
            mono
            onCommit={folder.commit}
            disabled={folder.pending}
          />
          <Button
            icon={FolderOpen}
            pending={folder.pending}
            onClick={folder.choose}
          >
            Choose…
          </Button>
        </Row>

        <Heading>Remote</Heading>
        <Row
          label="Upload to remote"
          help="New and changed songs upload automatically"
        >
          <Switch
            label="Upload to remote"
            checked={settings.remoteEnabled}
            onChange={(v) => void updateSettings({ remoteEnabled: v })}
          />
        </Row>
        <Row
          label="rclone remote"
          help="The name of a remote in your rclone config"
        >
          <TextInput
            value={settings.rcloneRemote}
            placeholder="e.g. vps"
            onCommit={(v) => void updateSettings({ rcloneRemote: v })}
          />
        </Row>
        <Row label="Remote folder">
          <TextInput
            value={settings.remoteFolder}
            placeholder="/home/me/music"
            mono
            onCommit={(v) => void updateSettings({ remoteFolder: v })}
          />
        </Row>

        <Heading>Lyrics</Heading>
        <Row label="Find lyrics" help="Off skips all lyrics lookups">
          <Switch
            label="Find lyrics"
            checked={settings.lyricsEnabled}
            onChange={(v) => void updateSettings({ lyricsEnabled: v })}
          />
        </Row>
        <Row
          label="Spotify lyrics server"
          help="Optional. Then YouTube Music, LRCLIB, PetitLyrics, NetEase"
        >
          <TextInput
            value={settings.lyricsServerUrl}
            placeholder="https://…"
            onCommit={(v) => void updateSettings({ lyricsServerUrl: v })}
          />
          <Button
            disabled={!settings.lyricsEnabled}
            title={settings.lyricsEnabled ? undefined : 'Find lyrics is off'}
            onClick={async () =>
              acknowledge(await recheckLyrics.run(), {
                queued: 'lyrics recheck',
                none: 'No songs need a lyrics recheck',
              })
            }
          >
            Recheck lyrics
          </Button>
          <Button
            disabled={!hasGenreSource(settings)}
            title={
              hasGenreSource(settings) ? undefined : 'No genre source available'
            }
            onClick={async () =>
              acknowledge(await recheckGenres.run(), {
                queued: 'genre lookup',
                none: 'No songs need a genre lookup',
              })
            }
          >
            Look up missing genres
          </Button>
        </Row>
        <Row label="Last.fm API key" help="Source of genres">
          <TextInput
            value={settings.lastfmApiKey}
            mono
            onCommit={(v) => void updateSettings({ lastfmApiKey: v })}
          />
        </Row>
      </div>
    </div>
  )
}
