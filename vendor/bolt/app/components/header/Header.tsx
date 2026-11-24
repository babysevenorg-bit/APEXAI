import { useStore } from '@nanostores/react';
import { ClientOnly } from 'remix-utils/client-only';
import { HeaderActionButtons } from './HeaderActionButtons.client';
import { openApexSettings } from '~/lib/apex-navigation';
import { ChatDescription } from '~/lib/persistence/ChatDescription.client';
import { chatStore } from '~/lib/stores/chat';
import { classNames } from '~/utils/classNames';

export function Header() {
  const chat = useStore(chatStore);

  return (
    <header
      className={classNames('flex items-center px-4 border-b h-[var(--header-height)]', {
        'border-transparent': !chat.started,
        'border-bolt-elements-borderColor': chat.started,
      })}
    >
      <div className="flex items-center gap-2 z-logo text-bolt-elements-textPrimary cursor-pointer">
        <div className="i-ph:sidebar-simple-duotone text-xl" />
        <a href="/" className="text-2xl font-semibold text-accent flex items-center">
          <img
            src="/apex-logo-light.svg"
            alt="Apex by Spyro Companies"
            className="w-[112px] inline-block dark:hidden"
          />
          <img
            src="/apex-logo-dark.svg"
            alt="Apex by Spyro Companies"
            className="w-[112px] inline-block hidden dark:block"
          />
        </a>
      </div>
      {chat.started && ( // Display ChatDescription and HeaderActionButtons only when the chat has started.
        <>
          <span className="flex-1 px-4 truncate text-center text-bolt-elements-textPrimary">
            <ClientOnly>{() => <ChatDescription />}</ClientOnly>
          </span>
          <ClientOnly>
            {() => (
              <div className="">
                <HeaderActionButtons chatStarted={chat.started} />
              </div>
            )}
          </ClientOnly>
        </>
      )}
      <button
        type="button"
        onClick={() => openApexSettings('settings')}
        title="Open Apex settings"
        className={classNames(
          'ml-auto flex items-center gap-1.5 rounded-md border border-bolt-elements-borderColor',
          'px-3 py-1.5 text-xs font-medium text-bolt-elements-textPrimary',
          'hover:bg-bolt-elements-background-depth-2 transition-colors',
        )}
      >
        <span className="i-ph:gear-six text-sm" aria-hidden="true" />
        <span>Apex Settings</span>
      </button>
    </header>
  );
}
