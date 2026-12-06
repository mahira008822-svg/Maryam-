import { useState } from 'react';
import { Footprints, Home, MessageCircle, X } from 'lucide-react';
import {
  CallRunnerButton,
  MascotHomePedestal,
  useMascotRunner,
} from './MascotRunnerProvider';

interface WelcomeHeroMascotProps {
  greetingTitle?: string;
  greetingSubtitle?: string;
}

export function WelcomeHeroMascot({
  greetingTitle = 'Welcome! Swagat Hai!',
  greetingSubtitle = 'Apni pasandida local shops se fast shopping karein, ya apni shop ka smart admin panel chalayein.',
}: WelcomeHeroMascotProps) {
  return (
    <div className="flex flex-col items-center text-center sm:items-start sm:text-left">
      <div className="relative inline-block mb-4">
        <div className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2.5 border border-[#E6DFD3] shadow-sm">
          <span className="text-sm font-semibold text-[#C2410C]">
            {greetingTitle}
          </span>
        </div>
        <div
          aria-hidden="true"
          className="hidden sm:block absolute -bottom-1.5 left-8 h-3 w-3 rotate-45 border-b border-r border-[#E6DFD3] bg-white"
        />
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-5">
        <MascotHomePedestal className="h-44 w-44 shrink-0" />

        <div className="max-w-sm space-y-2.5">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-900">
            Namaste! Meet Your 3D Bazaar Buddy
          </h2>
          <p className="text-sm leading-relaxed text-zinc-600">
            {greetingSubtitle}
          </p>
          <div className="pt-0.5 flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <CallRunnerButton label="Call 3D Runner Here" />
          </div>
        </div>
      </div>
    </div>
  );
}

interface FloatingMascotBuddyProps {
  message: string;
  subMessage?: string;
}

export function FloatingMascotBuddy({
  message,
  subMessage,
}: FloatingMascotBuddyProps) {
  const [open, setOpen] = useState(false);
  const { mode, reactionText, summonToElement, returnHome } = useMascotRunner();

  if (!open) {
    return (
      <div className="fixed bottom-4 right-4 z-30 flex items-center gap-2">
        <button
          type="button"
          data-mascot-label="Call 3D Runner Here"
          onClick={(e) => summonToElement(e.currentTarget, 'Call 3D Runner Here')}
          className="flex items-center gap-2 rounded-full border border-[#C2410C]/35 bg-white py-2 pl-3 pr-3.5 shadow-md transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]"
        >
          <Footprints className="h-4 w-4 text-[#C2410C] shrink-0" />
          <span className="text-xs font-semibold text-zinc-900 whitespace-nowrap">
            Call 3D Runner Here
          </span>
        </button>
        <button
          type="button"
          data-mascot-ignore="true"
          onClick={() => setOpen(true)}
          aria-label="Show welcome buddy details"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E6DFD3] bg-white text-[#C2410C] shadow-md hover:bg-[#FAF8F5] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
        >
          <MessageCircle className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="3D runner mascot controls"
      className="fixed bottom-4 right-4 z-30 flex max-w-xs items-start gap-3 rounded-2xl border border-[#E6DFD3] bg-white p-3.5 shadow-lg"
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#C2410C] truncate">{message}</p>
          <span className="text-[10px] font-mono uppercase text-zinc-500">
            {mode}
          </span>
        </div>
        <p className="text-xs text-zinc-600 line-clamp-2">
          {subMessage || reactionText}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <button
            type="button"
            data-mascot-label="Call 3D Runner Here"
            onClick={(e) => summonToElement(e.currentTarget, 'Call 3D Runner Here')}
            className="inline-flex items-center gap-1 rounded-lg bg-[#C2410C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#9A3412] transition-colors"
          >
            <Footprints className="h-3 w-3" />
            Call 3D Runner Here
          </button>
          <button
            type="button"
            data-mascot-ignore="true"
            onClick={returnHome}
            className="inline-flex items-center gap-1 rounded-lg border border-[#DED7CB] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-[#F3EFE8]"
          >
            <Home className="h-3 w-3" />
            Home
          </button>
        </div>
      </div>

      <button
        type="button"
        data-mascot-ignore="true"
        onClick={() => setOpen(false)}
        aria-label="Minimize welcome buddy"
        className="self-start rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-2 focus-visible:outline-[#C2410C]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </aside>
  );
}
