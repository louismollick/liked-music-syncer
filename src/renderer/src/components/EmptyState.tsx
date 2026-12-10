import { Check, FolderOpen, LogIn } from 'lucide-react'
import { hasSignedInAccount } from '../../../shared/accounts'
import { useLibraryFolder, useSignIn } from '../lib/actions'
import { useAppState } from '../lib/app-state'
import { Button } from './ui/Button'

/** Shown in the Library until the user is signed in and has chosen a folder. */
export function useSetupNeeded(): boolean {
  const { session, spotify, settings } = useAppState()
  if (!session || !settings) return false
  return !hasSignedInAccount(session, spotify) || !settings.libraryFolder
}

export function SetupEmptyState() {
  const { session, spotify, settings } = useAppState()
  const youtubeSignedIn = session?.state === 'signed_in'
  const spotifySignedIn = spotify?.state === 'signed_in'
  const signedIn = hasSignedInAccount(session, spotify)
  const hasFolder = Boolean(settings?.libraryFolder)
  const youtube = useSignIn('session:signIn')
  const spotifySignIn = useSignIn('spotify:signIn')
  const folder = useLibraryFolder()
  const variant = signedIn ? 'default' : 'primary'
  return (
    <div className="h-full flex items-center justify-center">
      <div className="max-w-sm text-center space-y-5 fade-in">
        <div>
          <div className="text-xl font-semibold tracking-tight">
            Your liked songs, as files you own
          </div>
          <div className="mt-2 text-[13px] text-zinc-400">
            Sign in to YouTube Music or Spotify and choose a folder. Liked songs
            download there, tagged and ready for Navidrome, Plex or any music
            app.
          </div>
        </div>
        <div className="flex flex-col gap-2 items-stretch">
          {youtubeSignedIn ? (
            <Done>Signed in to YouTube Music</Done>
          ) : (
            <Button
              variant={variant}
              icon={LogIn}
              pending={youtube.pending}
              onClick={youtube.onClick}
            >
              {youtube.pending
                ? 'Waiting for sign-in…'
                : 'Sign in to YouTube Music'}
            </Button>
          )}
          {spotifySignedIn ? (
            <Done>Signed in to Spotify</Done>
          ) : (
            <Button
              variant={variant}
              icon={LogIn}
              pending={spotifySignIn.pending}
              onClick={spotifySignIn.onClick}
            >
              {spotifySignIn.pending
                ? 'Waiting for sign-in…'
                : 'Sign in to Spotify'}
            </Button>
          )}
          <Button
            variant={signedIn && !hasFolder ? 'primary' : 'default'}
            icon={FolderOpen}
            pending={folder.pending}
            onClick={folder.choose}
          >
            {hasFolder ? settings?.libraryFolder : 'Choose a folder'}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** A finished setup step, in place of its button. */
function Done({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-8 flex items-center justify-center gap-1.5 text-[13px] text-zinc-400">
      <Check className="w-3.5 h-3.5 text-emerald-400" />
      {children}
    </div>
  )
}
