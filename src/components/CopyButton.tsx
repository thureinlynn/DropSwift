import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useI18n } from '../i18n/translations';

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  ariaLabel?: string;
  className?: string;
}

async function copyTextSafely(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand for restricted iframe contexts
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function CopyButton({
  text,
  label,
  copiedLabel,
  ariaLabel,
  className = '',
}: CopyButtonProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyTextSafely(text);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={ariaLabel || label || t('copyBtn')}
      className={`pressable inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
        copied
          ? 'bg-emerald-600 text-white'
          : 'border border-[#0B3C5D]/15 bg-[#E9F5FA] text-[#0B3C5D] hover:bg-[#0B3C5D] hover:text-white dark:border-sky-300/20 dark:bg-sky-950/70 dark:text-sky-200 dark:hover:bg-[#0A7EA4] dark:hover:text-white'
      } ${className}`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{copied ? copiedLabel || t('copiedBtn') : label || t('copyBtn')}</span>
    </button>
  );
}
