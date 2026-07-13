"use client";

import { useMemo, useState } from "react";
import countries from "world-countries";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export type IsoCountry = { name: string; code: string; flag: string };

const options: IsoCountry[] = countries
  .filter((country) => /^\d{3}$/.test(country.ccn3 || ""))
  .map((country) => ({ name: country.name.common, code: country.ccn3!, flag: country.flag }))
  .sort((a, b) => a.name.localeCompare(b.name));

export function CountryMultiSelect({ value, onChange }: { value: string[]; onChange: (codes: string[]) => void }) {
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options.slice(0, 12);
    return options.filter((country) => country.name.toLowerCase().includes(term) || country.code.includes(term)).slice(0, 12);
  }, [query]);
  const selected = value.map((code) => options.find((country) => country.code === code)).filter((country): country is IsoCountry => !!country);

  const add = (code: string) => {
    if (!value.includes(code)) onChange([...value, code]);
    setQuery("");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {selected.map((country) => (
          <span key={country.code} className="inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1.5 text-sm">
            <span>{country.flag}</span><span>{country.name}</span><span className="text-slate-500">{country.code}</span>
            <button type="button" className="ml-1 text-slate-400 hover:text-red-600" onClick={() => onChange(value.filter((code) => code !== country.code))} aria-label={`Remove ${country.name}`}>×</button>
          </span>
        ))}
      </div>
      <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Type a country name, for example Pakistan" />
      {query && (
        <div className="max-h-56 overflow-y-auto rounded-xl border bg-white p-1 shadow-lg">
          {matches.length ? matches.map((country) => (
            <Button key={country.code} type="button" variant="ghost" className="flex w-full justify-start gap-3" onClick={() => add(country.code)} disabled={value.includes(country.code)}>
              <span>{country.flag}</span><span className="flex-1 text-left">{country.name}</span><span className="text-slate-500">{country.code}</span>
            </Button>
          )) : <p className="p-3 text-sm text-slate-500">No matching country.</p>}
        </div>
      )}
    </div>
  );
}