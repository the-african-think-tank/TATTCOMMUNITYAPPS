"use client";

import { ALL_COUNTRIES } from "@/constants/countries";
import { COUNTRY_DIAL_CODES, composeE164 } from "@/constants/dial-codes";
import { EMAIL_CONSENT_WORDING, SMS_CONSENT_WORDING } from "@/lib/consent";
import { CheckCircle } from "lucide-react";

type PhoneConsentFieldsProps = {
  countryIso: string;
  nationalNumber: string;
  emailConsent: boolean;
  smsConsent: boolean;
  onCountryIsoChange: (iso: string) => void;
  onNationalNumberChange: (value: string) => void;
  onEmailConsentChange: (value: boolean) => void;
  onSmsConsentChange: (value: boolean) => void;
  variant?: "signup" | "settings";
};

export function PhoneConsentFields({
  countryIso,
  nationalNumber,
  emailConsent,
  smsConsent,
  onCountryIsoChange,
  onNationalNumberChange,
  onEmailConsentChange,
  onSmsConsentChange,
  variant = "signup",
}: PhoneConsentFieldsProps) {
  const e164 = composeE164(countryIso, nationalNumber);
  const smsDisabled = !e164;
  const isSignup = variant === "signup";
  const labelClass = isSignup
    ? "block text-sm font-medium leading-5 text-tatt-black"
    : "text-xs font-black uppercase tracking-widest text-tatt-gray";
  const inputClass = isSignup
    ? "w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm placeholder:text-gray-400 focus:border-tatt-lime focus:outline-none focus:ring-2 focus:ring-tatt-lime/20 transition-all"
    : "w-full bg-background border-border rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-tatt-lime outline-none";

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="phone-country" className={labelClass}>
          Phone number <span className="font-normal text-tatt-gray">(optional)</span>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,11rem)_1fr] gap-2">
          <select
            id="phone-country"
            value={countryIso}
            onChange={(event) => onCountryIsoChange(event.target.value)}
            className={`${inputClass} cursor-pointer`}
          >
            {ALL_COUNTRIES.map((country) => (
              <option key={country.code} value={country.code}>
                {country.flag} {country.name} (+{COUNTRY_DIAL_CODES[country.code] || "1"})
              </option>
            ))}
          </select>
          <input
            id="phone-national"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="Phone number"
            value={nationalNumber}
            onChange={(event) => {
              const next = event.target.value;
              onNationalNumberChange(next);
              if (!composeE164(countryIso, next) && smsConsent) {
                onSmsConsentChange(false);
              }
            }}
            className={inputClass}
          />
        </div>
      </div>

      <label className={`flex items-start gap-3 ${isSignup ? "" : "cursor-pointer"}`}>
        <button
          type="button"
          onClick={() => onEmailConsentChange(!emailConsent)}
          aria-pressed={emailConsent}
          aria-label={EMAIL_CONSENT_WORDING}
          className={`mt-0.5 size-4 rounded-[4px] border shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
            emailConsent ? "bg-tatt-lime border-tatt-lime" : "bg-surface border-border hover:border-tatt-lime/60"
          }`}
        >
          {emailConsent && <CheckCircle className="size-3 text-tatt-black" />}
        </button>
        <span className={`text-sm leading-5 ${isSignup ? "text-tatt-gray" : "text-foreground"}`}>
          {EMAIL_CONSENT_WORDING}
        </span>
      </label>

      <label className={`flex items-start gap-3 ${smsDisabled ? "opacity-60" : ""}`}>
        <button
          type="button"
          disabled={smsDisabled}
          onClick={() => {
            if (!smsDisabled) onSmsConsentChange(!smsConsent);
          }}
          aria-pressed={smsConsent}
          aria-label={SMS_CONSENT_WORDING}
          className={`mt-0.5 size-4 rounded-[4px] border shrink-0 flex items-center justify-center transition-colors ${
            smsDisabled ? "cursor-not-allowed" : "cursor-pointer"
          } ${smsConsent ? "bg-tatt-lime border-tatt-lime" : "bg-surface border-border hover:border-tatt-lime/60"}`}
        >
          {smsConsent && <CheckCircle className="size-3 text-tatt-black" />}
        </button>
        <span className={`text-sm leading-5 ${isSignup ? "text-tatt-gray" : "text-foreground"}`}>
          {SMS_CONSENT_WORDING}
        </span>
      </label>
    </div>
  );
}
