// Custom BandTime Brand Icons — synced with Figma Brand Assets (Icon Doc 82:1562 visual style)
// Bold rounded-stroke monoline icons designed for BandTime's dark studio & yellow hero cards.
import React from 'react';
import { SvgXml } from 'react-native-svg';
import { primitives } from '@/theme/tokens';

export interface BandIconProps {
  size?: number;
  color?: string;
}

/**
 * Folded-corner document with 5 lines inside — matches Figma node 82:1562 ("Icon Doc") 1:1.
 */
export function BandFileIcon({ size = 24, color = primitives.yellow500 }: BandIconProps) {
  const width = Math.round(size * (58 / 76));
  const xml = `<svg width="${width}" height="${size}" viewBox="0 0 58 76" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M4 4H37L54 21V72H4V4Z" stroke="${color}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M37 4V21H54" stroke="${color}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <line x1="13" y1="31" x2="45" y2="31" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
    <line x1="13" y1="39.5" x2="45" y2="39.5" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
    <line x1="13" y1="48" x2="45" y2="48" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
    <line x1="13" y1="56.5" x2="45" y2="56.5" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
    <line x1="13" y1="64.5" x2="34" y2="64.5" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
  </svg>`;
  return <SvgXml xml={xml} width={width} height={size} />;
}

/**
 * Event / Calendar icon in matching bold rounded-stroke BandTime style.
 */
export function BandEventIcon({ size = 24, color = primitives.yellow500 }: BandIconProps) {
  const xml = `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="6" y="13" width="52" height="45" rx="6" stroke="${color}" stroke-width="4.2" stroke-linejoin="round"/>
    <line x1="6" y1="26" x2="58" y2="26" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
    <line x1="20" y1="6" x2="20" y2="18" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
    <line x1="44" y1="6" x2="44" y2="18" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
    <line x1="18" y1="37" x2="32" y2="37" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
    <line x1="18" y1="47" x2="42" y2="47" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
    <circle cx="44" cy="37" r="3" fill="${color}"/>
  </svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}

/**
 * Instrument (guitar) icon in matching bold rounded-stroke BandTime style.
 */
export function BandInstrumentIcon({ size = 24, color = primitives.yellow500 }: BandIconProps) {
  const xml = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="m11.9 12.1 4.514-4.514" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4z" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="m6 16 2 2" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M8.2 9.9C8.7 8.8 9.8 8 11 8c2.8 0 5 2.2 5 5 0 1.2-.8 2.3-1.9 2.8l-.9.4A2 2 0 0 0 12 18a4 4 0 0 1-4 4c-3.3 0-6-2.7-6-6a4 4 0 0 1 4-4 2 2 0 0 0 1.8-1.2z" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="11.5" cy="12.5" r="0.8" fill="${color}"/>
  </svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}

/**
 * Band Member icon in matching bold rounded-stroke BandTime style.
 */
export function BandMemberIcon({ size = 24, color = primitives.yellow500 }: BandIconProps) {
  const xml = `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="21" r="11" stroke="${color}" stroke-width="4.2"/>
    <path d="M12 56C12 45 20.5 38 32 38C43.5 38 52 45 52 56" stroke="${color}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <line x1="12" y1="56" x2="52" y2="56" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
  </svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}

/**
 * Song / Track icon in matching bold rounded-stroke BandTime style.
 */
export function BandSongIcon({ size = 24, color = primitives.yellow500 }: BandIconProps) {
  const xml = `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M24 47V14L52 9V42" stroke="${color}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <line x1="24" y1="24" x2="52" y2="19" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
    <circle cx="17" cy="48" r="7" stroke="${color}" stroke-width="4.2"/>
    <circle cx="45" cy="43" r="7" stroke="${color}" stroke-width="4.2"/>
  </svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}


/**
 * Reminder / Bell icon in matching bold rounded-stroke BandTime style.
 */
export function BandReminderIcon({ size = 24, color = primitives.yellow500 }: BandIconProps) {
  const xml = `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M48 26C48 17.1634 40.8366 10 32 10C23.1634 10 16 17.1634 16 26C16 40 10 45 10 45H54C54 45 48 40 48 26Z" stroke="${color}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M26.5 53C27.8 55.2 29.8 56.5 32 56.5C34.2 56.5 36.2 55.2 37.5 53" stroke="${color}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <line x1="32" y1="6" x2="32" y2="10" stroke="${color}" stroke-width="4.2" stroke-linecap="round"/>
  </svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}


/**
 * Megaphone / Band Board icon in matching bold rounded-stroke BandTime style.
 */
export function BandMegaphoneIcon({ size = 24, color = primitives.yellow500 }: BandIconProps) {
  const xml = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="m3 11 18-5v12L3 14v-3z" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}
