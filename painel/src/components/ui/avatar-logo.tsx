"use client";
import { useId } from "react";

interface AvatarLogoProps {
  size?: number;
  className?: string;
  mood?: "idle" | "happy" | "working";
}

// Contorno da arte original da Pepper (640 × 640), sem o selo nem a tipografia.
const contorno = "M141 182 L148 162 Q152 159 184 180 L143 188 Q139 188 141 182 Z M156 144 L174 122 Q178 119 196 160 Q198 166 191 162 Z M193 113 Q207 105 218 106 L213 150 Q210 157 193 113 Z M263 138 Q285 101 337 108 Q360 57 393 61 C415 61 427 99 403 97 Q383 97 371 116 Q419 138 415 187 L401 181 L404 198 C427 176 473 199 466 230 Q465 244 453 249 L457 262 Q473 261 477 276 L507 344 Q514 364 495 367 L358 377 Q328 375 334 351 L340 328 C292 380 222 386 174 361 C136 342 135 319 159 325 Q204 337 224 282 Q205 281 191 272 Q151 279 155 235 Q158 207 191 200 Q193 157 222 172 Q241 183 221 213 L225 221 L230 213 Q238 163 279 141 Q255 150 263 138 Z M222 249 L228 246 L228 255 Z M381 256 L391 235 L395 237 L388 256 Z";
export function AvatarLogo({ size=36, className="" }:AvatarLogoProps){
  const id="pepper-"+useId().replace(/:/g,"");
  return <svg viewBox="125 46 400 347" width={size} height={Math.round(size*.8675)}
    className={className} role="img" aria-label="Mascote Pepper Ofertas" style={{flexShrink:0}}>
    <defs><clipPath id={id}><path d={contorno} clipRule="evenodd"/></clipPath></defs>
    <path d={contorno} fill="none" stroke="#fff9e8" strokeWidth={size<100?16:10} strokeLinejoin="round"/>
    <image href="/pepper.png" width="640" height="640" clipPath={`url(#${id})`}/>
  </svg>;
}
