import { startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { HydratedRouter } from 'react-router/dom';
import { installApexAgentToolBridge } from '~/lib/runtime/apexAgentToolBridge';
import '~/utils/clearLocks';

installApexAgentToolBridge();

startTransition(() => {
  hydrateRoot(document, <HydratedRouter />);
});
