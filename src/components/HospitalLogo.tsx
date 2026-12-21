import React, { useState } from 'react';
import { resolvePublicAssetUrl } from '../data/officialAccounts';

interface HospitalLogoProps {
  className?: string;
}

export const HospitalLogo: React.FC<HospitalLogoProps> = ({ className = 'w-11 h-11' }) => {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return (
      <div
        className={`${className} rounded-full bg-emerald-800 text-white flex items-center justify-center shrink-0 border border-emerald-900`}
        aria-label="ตราโรงพยาบาลสังขละบุรี"
      >
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 4v16M4 12h16" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={resolvePublicAssetUrl('/assets/aistudio/Logo_SK_26693d5e.png')}
      alt="ตราโรงพยาบาลสังขละบุรี"
      referrerPolicy="no-referrer"
      onError={() => setImgError(true)}
      className={`${className} rounded-full object-contain bg-white shrink-0 border border-slate-200`}
    />
  );
};
