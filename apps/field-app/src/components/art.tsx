import { useEffect, useState } from 'react';
import qicPhoto from '../assets/pcap/activity-qic.jpg';
import dicPhoto from '../assets/pcap/activity-dic.jpg';
import surveyPhoto from '../assets/pcap/activity-survey.jpg';
import tpvPhoto from '../assets/pcap/activity-tpv.jpg';
import harvesterPhoto from '../assets/pcap/mosaic-harvester.jpg';
import burntFieldPhoto from '../assets/pcap/mosaic-burnt-field.jpg';
import nespakLogo from '../assets/pcap/nespak-logo.jpg';

const photos = {
  qic: qicPhoto,
  dic: dicPhoto,
  survey: surveyPhoto,
  tpv: tpvPhoto,
};

export function PcapLogo({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 rounded-xl bg-white p-1.5 shadow-sm ${className}`}>
      <span className="grid grid-cols-2 gap-1">
        <i className="h-2.5 w-2.5 rounded-[4px] bg-brand not-italic" />
        <i className="h-2.5 w-2.5 rounded-[4px] bg-brand-blue not-italic" />
        <i className="h-2.5 w-2.5 rounded-[4px] bg-brand-blue not-italic" />
        <i className="h-2.5 w-2.5 rounded-[4px] bg-brand not-italic" />
      </span>
    </span>
  );
}

export function OnlineStatus({ compact = false }: { compact?: boolean }) {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const updateStatus = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateStatus);
    window.addEventListener('offline', updateStatus);
    return () => {
      window.removeEventListener('online', updateStatus);
      window.removeEventListener('offline', updateStatus);
    };
  }, []);

  return (
    <span className={`inline-flex min-h-6 shrink-0 items-center gap-1.5 rounded-full border border-brand/15 bg-brand-light px-2.5 text-[11px] font-semibold text-brand ${compact ? 'px-2' : ''}`}>
      <span className={`h-2 w-2 rounded-full ${online ? 'bg-brand' : 'bg-amber-500'}`} />
      {!compact && (online ? 'Online' : 'Offline')}
    </span>
  );
}

export function BrandLockup() {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <PcapLogo className="rounded-2xl p-2" />
      <div className="min-w-0 leading-tight">
        <div className="text-[11px] font-extrabold tracking-[0.035em] text-brand sm:text-xs">
          PUNJAB CLEAN AIR PROGRAM
        </div>
        <div className="mt-0.5 text-[9px] font-bold tracking-[0.025em] text-brand-blue sm:text-[10px]">
          PCAP (AGRICULTURE COMPONENT)
        </div>
      </div>
    </div>
  );
}

export function NespakLogo() {
  return <img src={nespakLogo} alt="NESPAK" className="h-9 w-[55px] shrink-0 object-contain" />;
}

export function PhotoMosaic() {
  return (
    <div aria-hidden="true" className="pcap-photo-mosaic grid grid-cols-8 grid-rows-3 gap-1.5">
      <img src={qicPhoto} alt="" className="col-span-2 row-span-2 col-start-1 row-start-1 h-full w-full rounded-xl object-cover" />
      <span className="col-start-3 row-start-1 aspect-square rounded-xl bg-brand" />
      <img src={burntFieldPhoto} alt="" className="col-span-3 row-span-2 col-start-4 row-start-1 h-full w-full rounded-xl object-cover" />
      <span className="col-start-7 row-start-1 aspect-square rounded-xl bg-brand-blue" />
      <span className="col-start-3 row-start-2 aspect-square rounded-xl bg-brand-blue" />
      <img src={surveyPhoto} alt="" className="col-span-2 col-start-7 row-start-2 h-full w-full rounded-xl object-cover" />
      <img src={tpvPhoto} alt="" className="col-start-1 row-start-3 h-full w-full rounded-xl object-cover" />
      <span className="col-start-2 row-start-3 aspect-square rounded-xl bg-brand-blue" />
      <img src={dicPhoto} alt="" className="col-span-3 col-start-3 row-start-3 h-full w-full rounded-xl object-cover" />
      <span className="col-start-6 row-start-3 aspect-square rounded-xl bg-brand" />
      <img src={harvesterPhoto} alt="" className="col-span-2 col-start-7 row-start-3 h-full w-full rounded-xl object-cover" />
    </div>
  );
}

export function PhotoStrip() {
  return (
    <div aria-hidden="true" className="grid h-12 grid-cols-7 gap-1.5">
      <img src={qicPhoto} alt="" className="h-12 w-full rounded-xl object-cover" />
      <span className="rounded-xl bg-brand" />
      <img src={dicPhoto} alt="" className="col-span-2 h-12 w-full rounded-xl object-cover" />
      <span className="rounded-xl bg-brand-blue" />
      <img src={tpvPhoto} alt="" className="h-12 w-full rounded-xl object-cover" />
      <span className="rounded-xl bg-brand" />
    </div>
  );
}

export function ActivityThumb({ code, title }: { code: string; title: string }) {
  const photo = code === 'QIC' ? photos.qic
    : code === 'DIC' ? photos.dic
      : code === 'SURVEY' ? photos.survey
        : photos.tpv;
  const badgeColor = code === 'DIC' || code === 'TPV' ? 'bg-brand-blue' : 'bg-brand';
  const icon = code === 'QIC' ? '✓' : code === 'DIC' ? '↗' : code === 'SURVEY' ? '▥' : '⌖';

  return (
    <span className="relative block h-11 w-11 shrink-0">
      <img src={photo} alt="" className="h-11 w-11 rounded-lg object-cover" />
      <span aria-hidden="true" className={`absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border-2 border-white text-[10px] font-bold text-white ${badgeColor}`}>
        {icon}
      </span>
      <span className="sr-only">{title}</span>
    </span>
  );
}
