import React, { useMemo, useState } from 'react';
import { ArrowUpRight, RotateCcw } from 'lucide-react';
import { createBlankLineItem, formatUsd } from '../lib/format';
import { useLBF } from '../lib/store';
import { ServiceCategoryId } from '../types/lbf';

interface CalculatorsViewProps {
  onGoToInvoices: () => void;
}

const CALC_TABS: Array<{ id: ServiceCategoryId; num: string; label: string }> = [
  { id: 'line-boring', num: '01', label: 'Line Boring RPM' },
  { id: 'mobilization', num: '02', label: 'Rig Mobilization' },
  { id: 'bucket-wear', num: '03', label: 'Bucket Hardfacing' },
  { id: 'hardox-edge', num: '04', label: 'Hardox Edge' },
  { id: 'co2-welding', num: '05', label: 'CO2 Heat Input' },
  { id: 'gearbox-overhaul', num: '06', label: 'Gearbox Overhaul' },
  { id: 'new-fabrication', num: '07', label: 'New Fabrication' },
];

export const CalculatorsView: React.FC<CalculatorsViewProps> = ({ onGoToInvoices }) => {
  const { queueItemsForNewInvoice, permissions } = useLBF();
  const [active, setActive] = useState<ServiceCategoryId>('line-boring');

  // 01. Line Boring RPM / Feed
  const [boreDia, setBoreDia] = useState(110);
  const [boreLen, setBoreLen] = useState(140);
  const [boreQty, setBoreQty] = useState(4);
  const [cuttingSpeed, setCuttingSpeed] = useState(135); // m/min carbide
  const [feedPerRev, setFeedPerRev] = useState(0.18); // mm/rev
  const [radialStock, setRadialStock] = useState(2.2); // mm weld build-up
  const [depthCut, setDepthCut] = useState(0.6); // mm/pass
  const [boreRate, setBoreRate] = useState(265);

  // 02. Mobile Rig Mobilization
  const [distanceKm, setDistanceKm] = useState(185);
  const [roundTrip, setRoundTrip] = useState(true);
  const [fuelBurnL100, setFuelBurnL100] = useState(18);
  const [fuelPrice, setFuelPrice] = useState(1.62);
  const [ratePerKm, setRatePerKm] = useState(1.45);
  const [rigBaseFee, setRigBaseFee] = useState(195);
  const [overnightNights, setOvernightNights] = useState(1);
  const [techCount, setTechCount] = useState(2);

  // 03. Bucket Wear / Hardfacing
  const [wearLenM, setWearLenM] = useState(2.4);
  const [wearWidM, setWearWidM] = useState(1.35);
  const [coveragePct, setCoveragePct] = useState(85);
  const [passes, setPasses] = useState(2);
  const [wireKgPerM2, setWireKgPerM2] = useState(8.5);
  const [wearRateM2, setWearRateM2] = useState(195);

  // 04. Hardox Cutting Edge
  const [hxLenMm, setHxLenMm] = useState(3400);
  const [hxWidMm, setHxWidMm] = useState(305);
  const [hxThickMm, setHxThickMm] = useState(45);
  const [hxGrade, setHxGrade] = useState<'450' | '500'>('500');
  const [hxSteelUsdKg, setHxSteelUsdKg] = useState(3.4);
  const [hxMarkupPct, setHxMarkupPct] = useState(28);

  // 05. CO2 Welding Heat Input
  const [weldAmps, setWeldAmps] = useState(245);
  const [weldVolts, setWeldVolts] = useState(28);
  const [travelMmMin, setTravelMmMin] = useState(320);
  const [efficiency, setEfficiency] = useState(0.8); // GMAW/FCAW
  const [weldHours, setWeldHours] = useState(8);
  const [weldRateHr, setWeldRateHr] = useState(78);

  // 06. Gearbox Overhaul
  const [gbHours, setGbHours] = useState(14);
  const [gbRateHr, setGbRateHr] = useState(65);
  const [gbBearingUsd, setGbBearingUsd] = useState(480);
  const [gbSealUsd, setGbSealUsd] = useState(165);
  const [gbOilLiters, setGbOilLiters] = useState(18);
  const [gbPinionMod, setGbPinionMod] = useState(8);

  // 07. New Bucket Fabrication
  const [fabShellKg, setFabShellKg] = useState(920);
  const [fabHardoxKg, setFabHardoxKg] = useState(540);
  const [fabTeethCount, setFabTeethCount] = useState(5);
  const [fabToothUsd, setFabToothUsd] = useState(145);
  const [fabLaborHrs, setFabLaborHrs] = useState(42);
  const [fabLaborRate, setFabLaborRate] = useState(52);
  const [fabOverheadPct, setFabOverheadPct] = useState(20);

  const lineBoringCalc = useMemo(() => {
    const d = Math.max(20, boreDia);
    const rpmRough = (1000 * cuttingSpeed) / (Math.PI * d);
    const rpmFinish = rpmRough * 1.25;
    const feedMmMin = rpmRough * feedPerRev;
    const passCount = Math.max(1, Math.ceil(radialStock / Math.max(0.1, depthCut)));
    const minPerBore = (boreLen / Math.max(1, feedMmMin)) * passCount + 18; // setup/measure
    const totalHours = (minPerBore * boreQty) / 60;
    const totalUsd = boreQty * boreRate;
    return { rpmRough, rpmFinish, feedMmMin, passCount, minPerBore, totalHours, totalUsd };
  }, [boreDia, boreLen, boreQty, cuttingSpeed, feedPerRev, radialStock, depthCut, boreRate]);

  const mobCalc = useMemo(() => {
    const km = distanceKm * (roundTrip ? 2 : 1);
    const liters = (km / 100) * fuelBurnL100;
    const fuelUsd = liters * fuelPrice;
    const mileageUsd = km * ratePerKm;
    const subsistenceUsd = overnightNights * techCount * 65;
    const totalUsd = rigBaseFee + mileageUsd + fuelUsd + subsistenceUsd;
    return { km, liters, fuelUsd, mileageUsd, subsistenceUsd, totalUsd };
  }, [distanceKm, roundTrip, fuelBurnL100, fuelPrice, ratePerKm, rigBaseFee, overnightNights, techCount]);

  const wearCalc = useMemo(() => {
    const areaM2 = wearLenM * wearWidM * (coveragePct / 100);
    const totalWireKg = areaM2 * wireKgPerM2 * passes;
    const rolls15kg = Math.ceil(totalWireKg / 15);
    const totalUsd = areaM2 * wearRateM2 + totalWireKg * 8.5;
    return { areaM2, totalWireKg, rolls15kg, totalUsd };
  }, [wearLenM, wearWidM, coveragePct, passes, wireKgPerM2, wearRateM2]);

  const hardoxCalc = useMemo(() => {
    const density = 7850; // kg/m³
    const volM3 = (hxLenMm / 1000) * (hxWidMm / 1000) * (hxThickMm / 1000);
    const massKg = volM3 * density;
    const materialCost = massKg * hxSteelUsdKg;
    const preheatC = hxThickMm >= 40 ? (hxGrade === '500' ? 200 : 175) : hxThickMm >= 25 ? 150 : 100;
    const totalUsd = materialCost * (1 + hxMarkupPct / 100);
    return { massKg, materialCost, preheatC, totalUsd };
  }, [hxLenMm, hxWidMm, hxThickMm, hxGrade, hxSteelUsdKg, hxMarkupPct]);

  const weldCalc = useMemo(() => {
    const speedMmS = Math.max(0.5, travelMmMin / 60);
    const heatInputKjMm = (efficiency * weldVolts * weldAmps) / (1000 * speedMmS);
    const safeRange = heatInputKjMm >= 0.8 && heatInputKjMm <= 2.2 ? 'Within structural envelope (0.8–2.2 kJ/mm)' : heatInputKjMm < 0.8 ? 'Low — risk of lack of fusion' : 'High — risk of HAZ softening';
    const powerKw = (weldVolts * weldAmps) / 1000;
    const totalUsd = weldHours * weldRateHr;
    return { speedMmS, heatInputKjMm, safeRange, powerKw, totalUsd };
  }, [weldAmps, weldVolts, travelMmMin, efficiency, weldHours, weldRateHr]);

  const gearboxCalc = useMemo(() => {
    const oilUsd = gbOilLiters * 6.8;
    const laborUsd = gbHours * gbRateHr;
    const recommendedBacklashMm = gbPinionMod * 0.035;
    const maxBacklashMm = gbPinionMod * 0.065;
    const totalUsd = laborUsd + gbBearingUsd + gbSealUsd + oilUsd;
    return { oilUsd, laborUsd, recommendedBacklashMm, maxBacklashMm, totalUsd };
  }, [gbHours, gbRateHr, gbBearingUsd, gbSealUsd, gbOilLiters, gbPinionMod]);

  const fabCalc = useMemo(() => {
    const steelCost = fabShellKg * 1.95 + fabHardoxKg * 3.45;
    const teethCost = fabTeethCount * fabToothUsd;
    const laborCost = fabLaborHrs * fabLaborRate;
    const subtotal = steelCost + teethCost + laborCost;
    const totalMassKg = fabShellKg + fabHardoxKg + fabTeethCount * 14;
    const totalUsd = subtotal * (1 + fabOverheadPct / 100);
    return { steelCost, teethCost, laborCost, totalMassKg, totalUsd };
  }, [fabShellKg, fabHardoxKg, fabTeethCount, fabToothUsd, fabLaborHrs, fabLaborRate, fabOverheadPct]);

  const pushCurrentToInvoice = () => {
    if (active === 'line-boring') {
      queueItemsForNewInvoice(
        [
          createBlankLineItem(
            'line-boring',
            `Mobile line boring Ø${boreDia}mm × ${boreLen}mm (${boreQty} bores)`,
            'bore',
            boreRate,
            boreQty,
            `${Math.round(lineBoringCalc.rpmRough)} RPM rough · ${Math.round(lineBoringCalc.rpmFinish)} RPM finish · ${lineBoringCalc.passCount} passes`
          ),
        ],
        onGoToInvoices
      );
    } else if (active === 'mobilization') {
      queueItemsForNewInvoice(
        [
          createBlankLineItem(
            'mobilization',
            `Mobile rig dispatch (${mobCalc.km} km ${roundTrip ? 'round trip' : 'one way'}, ${techCount} techs)`,
            'trip',
            Number(mobCalc.totalUsd.toFixed(2)),
            1,
            `Fuel est. ${mobCalc.liters.toFixed(1)} L · ${overnightNights} night(s)`
          ),
        ],
        onGoToInvoices
      );
    } else if (active === 'bucket-wear') {
      queueItemsForNewInvoice(
        [
          createBlankLineItem(
            'bucket-wear',
            `Bucket hardfacing overlay (${wearCalc.areaM2.toFixed(2)} m², ${passes} passes)`,
            'job',
            Number(wearCalc.totalUsd.toFixed(2)),
            1,
            `Wire est. ${wearCalc.totalWireKg.toFixed(1)} kg (${wearCalc.rolls15kg} × 15kg spools)`
          ),
        ],
        onGoToInvoices
      );
    } else if (active === 'hardox-edge') {
      queueItemsForNewInvoice(
        [
          createBlankLineItem(
            'hardox-edge',
            `Hardox ${hxGrade} cutting edge ${hxLenMm}×${hxWidMm}×${hxThickMm}mm`,
            'plate',
            Number(hardoxCalc.totalUsd.toFixed(2)),
            1,
            `Est. mass ${hardoxCalc.massKg.toFixed(1)} kg · Pre-heat ${hardoxCalc.preheatC}°C`
          ),
        ],
        onGoToInvoices
      );
    } else if (active === 'co2-welding') {
      queueItemsForNewInvoice(
        [
          createBlankLineItem(
            'co2-welding',
            `Structural CO2 welding (${weldAmps}A / ${weldVolts}V)`,
            'hr',
            weldRateHr,
            weldHours,
            `Heat input ${weldCalc.heatInputKjMm.toFixed(2)} kJ/mm · ${weldCalc.powerKw.toFixed(1)} kW`
          ),
        ],
        onGoToInvoices
      );
    } else if (active === 'gearbox-overhaul') {
      queueItemsForNewInvoice(
        [
          createBlankLineItem(
            'gearbox-overhaul',
            `Gearbox / swing drive overhaul incl. bearings, seals & ${gbOilLiters}L oil`,
            'job',
            Number(gearboxCalc.totalUsd.toFixed(2)),
            1,
            `Target backlash ${gearboxCalc.recommendedBacklashMm.toFixed(2)}–${gearboxCalc.maxBacklashMm.toFixed(2)} mm`
          ),
        ],
        onGoToInvoices
      );
    } else {
      queueItemsForNewInvoice(
        [
          createBlankLineItem(
            'new-fabrication',
            `New heavy rock bucket fabrication (${fabCalc.totalMassKg.toFixed(0)} kg est.)`,
            'unit',
            Number(fabCalc.totalUsd.toFixed(2)),
            1,
            `Shell ${fabShellKg}kg · Hardox ${fabHardoxKg}kg · ${fabTeethCount} GET teeth`
          ),
        ],
        onGoToInvoices
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Segmented Calculator Picker */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-slate-200/70 dark:bg-slate-800/80 rounded-xl">
        {CALC_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActive(t.id)}
            className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              active === t.id
                ? 'bg-white dark:bg-[#121820] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span className="font-mono text-[11px] opacity-60 mr-1.5">{t.num}</span>
            {t.label}
          </button>
        ))}
      </div>

      {/* Calculator Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          {active === 'line-boring' && (
            <>
              <CalcHeading title="01. Line Boring RPM, Feed & Time" formula="RPM = (1000 × Vc) / (π × D)" />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <NumField label="Bore Diameter (mm)" value={boreDia} onChange={setBoreDia} />
                <NumField label="Bore Length (mm)" value={boreLen} onChange={setBoreLen} />
                <NumField label="Number of Bores" value={boreQty} onChange={setBoreQty} />
                <NumField label="Cutting Speed Vc (m/min)" value={cuttingSpeed} onChange={setCuttingSpeed} />
                <NumField label="Feed / Rev (mm)" value={feedPerRev} step={0.02} onChange={setFeedPerRev} />
                <NumField label="Radial Build-Up (mm)" value={radialStock} step={0.1} onChange={setRadialStock} />
                <NumField label="Depth of Cut (mm)" value={depthCut} step={0.1} onChange={setDepthCut} />
                <NumField label="Rate per Bore (USD)" value={boreRate} onChange={setBoreRate} />
              </div>
            </>
          )}

          {active === 'mobilization' && (
            <>
              <CalcHeading title="02. Mobile Rig Mobilization" formula="Total = Base + (km × Rate) + Fuel + Subsistence" />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <NumField label="One-Way Distance (km)" value={distanceKm} onChange={setDistanceKm} />
                <NumField label="Base Rig Fee (USD)" value={rigBaseFee} onChange={setRigBaseFee} />
                <NumField label="Rate per km (USD)" value={ratePerKm} step={0.05} onChange={setRatePerKm} />
                <NumField label="Fuel Burn (L/100km)" value={fuelBurnL100} onChange={setFuelBurnL100} />
                <NumField label="Diesel Price (USD/L)" value={fuelPrice} step={0.02} onChange={setFuelPrice} />
                <NumField label="Technicians" value={techCount} onChange={setTechCount} />
                <NumField label="Overnight Nights" value={overnightNights} onChange={setOvernightNights} />
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={roundTrip} onChange={(e) => setRoundTrip(e.target.checked)} className="accent-[#B45309]" />
                    Include return trip (×2)
                  </label>
                </div>
              </div>
            </>
          )}

          {active === 'bucket-wear' && (
            <>
              <CalcHeading title="03. Bucket Wear & Hardfacing" formula="Area = L × W × Coverage%  |  Wire = Area × kg/m² × Passes" />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <NumField label="Wear Length (m)" value={wearLenM} step={0.1} onChange={setWearLenM} />
                <NumField label="Wear Width (m)" value={wearWidM} step={0.05} onChange={setWearWidM} />
                <NumField label="Coverage (%)" value={coveragePct} onChange={setCoveragePct} />
                <NumField label="Weld Passes" value={passes} onChange={setPasses} />
                <NumField label="Wire Rate (kg/m²)" value={wireKgPerM2} step={0.5} onChange={setWireKgPerM2} />
                <NumField label="Labour Rate (USD/m²)" value={wearRateM2} onChange={setWearRateM2} />
              </div>
            </>
          )}

          {active === 'hardox-edge' && (
            <>
              <CalcHeading title="04. Hardox Cutting Edge Plate" formula="Mass (kg) = L × W × T (m³) × 7,850 kg/m³" />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <NumField label="Length (mm)" value={hxLenMm} onChange={setHxLenMm} />
                <NumField label="Width (mm)" value={hxWidMm} onChange={setHxWidMm} />
                <NumField label="Thickness (mm)" value={hxThickMm} onChange={setHxThickMm} />
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Steel Grade</label>
                  <select
                    value={hxGrade}
                    onChange={(e) => setHxGrade(e.target.value as '450' | '500')}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="450">Hardox 450</option>
                    <option value="500">Hardox 500</option>
                  </select>
                </div>
                <NumField label="Plate Cost (USD/kg)" value={hxSteelUsdKg} step={0.1} onChange={setHxSteelUsdKg} />
                <NumField label="Cut/Weld Markup (%)" value={hxMarkupPct} onChange={setHxMarkupPct} />
              </div>
            </>
          )}

          {active === 'co2-welding' && (
            <>
              <CalcHeading title="05. CO2 Welding Heat Input" formula="Q (kJ/mm) = (η × V × A) / (1000 × v)" />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <NumField label="Current (Amps)" value={weldAmps} onChange={setWeldAmps} />
                <NumField label="Arc Voltage (V)" value={weldVolts} onChange={setWeldVolts} />
                <NumField label="Travel Speed (mm/min)" value={travelMmMin} onChange={setTravelMmMin} />
                <NumField label="Thermal Eff. (η)" value={efficiency} step={0.05} onChange={setEfficiency} />
                <NumField label="Estimated Hours" value={weldHours} step={0.5} onChange={setWeldHours} />
                <NumField label="Welding Rate (USD/hr)" value={weldRateHr} onChange={setWeldRateHr} />
              </div>
            </>
          )}

          {active === 'gearbox-overhaul' && (
            <>
              <CalcHeading title="06. Gearbox & Swing Drive Overhaul" formula="Backlash = Module × (0.035 to 0.065) mm" />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <NumField label="Rebuild Hours" value={gbHours} onChange={setGbHours} />
                <NumField label="Labour Rate (USD/hr)" value={gbRateHr} onChange={setGbRateHr} />
                <NumField label="Bearings Kit (USD)" value={gbBearingUsd} onChange={setGbBearingUsd} />
                <NumField label="Seals & Shims (USD)" value={gbSealUsd} onChange={setGbSealUsd} />
                <NumField label="ISO VG 220 Oil (L)" value={gbOilLiters} onChange={setGbOilLiters} />
                <NumField label="Pinion Gear Module" value={gbPinionMod} step={0.5} onChange={setGbPinionMod} />
              </div>
            </>
          )}

          {active === 'new-fabrication' && (
            <>
              <CalcHeading title="07. New Bucket Fabrication" formula="Quote = (Shell + Hardox + Teeth + Labour) × (1 + Overhead)" />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <NumField label="Structural Shell (kg)" value={fabShellKg} onChange={setFabShellKg} />
                <NumField label="Hardox Wear Plate (kg)" value={fabHardoxKg} onChange={setFabHardoxKg} />
                <NumField label="GET Teeth Count" value={fabTeethCount} onChange={setFabTeethCount} />
                <NumField label="Cost / Tooth (USD)" value={fabToothUsd} onChange={setFabToothUsd} />
                <NumField label="Fab Labour Hours" value={fabLaborHrs} onChange={setFabLaborHrs} />
                <NumField label="Labour Rate (USD/hr)" value={fabLaborRate} onChange={setFabLaborRate} />
                <NumField label="Workshop Overhead (%)" value={fabOverheadPct} onChange={setFabOverheadPct} />
              </div>
            </>
          )}
        </div>

        {/* Results & Push Panel */}
        <div className="lg:col-span-5 bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Calculated Specification & Estimate
            </h3>

            {active === 'line-boring' && (
              <ResultList
                rows={[
                  ['Rough Boring Speed', `${Math.round(lineBoringCalc.rpmRough)} RPM`],
                  ['Finish Pass Speed', `${Math.round(lineBoringCalc.rpmFinish)} RPM`],
                  ['Feed Rate', `${lineBoringCalc.feedMmMin.toFixed(1)} mm/min`],
                  ['Estimated Passes', `${lineBoringCalc.passCount} passes`],
                  ['Total Machining Time', `${lineBoringCalc.totalHours.toFixed(2)} hrs`],
                ]}
                totalUsd={lineBoringCalc.totalUsd}
              />
            )}

            {active === 'mobilization' && (
              <ResultList
                rows={[
                  ['Total Distance', `${mobCalc.km} km`],
                  ['Est. Fuel Required', `${mobCalc.liters.toFixed(1)} L`],
                  ['Fuel Cost', formatUsd(mobCalc.fuelUsd)],
                  ['Distance Charge', formatUsd(mobCalc.mileageUsd)],
                  ['Crew Subsistence', formatUsd(mobCalc.subsistenceUsd)],
                ]}
                totalUsd={mobCalc.totalUsd}
              />
            )}

            {active === 'bucket-wear' && (
              <ResultList
                rows={[
                  ['Protected Area', `${wearCalc.areaM2.toFixed(2)} m²`],
                  ['Hardfacing Wire', `${wearCalc.totalWireKg.toFixed(1)} kg`],
                  ['15 kg Spools Needed', `${wearCalc.rolls15kg} spools`],
                ]}
                totalUsd={wearCalc.totalUsd}
              />
            )}

            {active === 'hardox-edge' && (
              <ResultList
                rows={[
                  ['Plate Mass', `${hardoxCalc.massKg.toFixed(1)} kg`],
                  ['Base Material Cost', formatUsd(hardoxCalc.materialCost)],
                  ['Min. Pre-Heat Temp', `${hardoxCalc.preheatC} °C`],
                  ['Steel Specification', `Hardox ${hxGrade}`],
                ]}
                totalUsd={hardoxCalc.totalUsd}
              />
            )}

            {active === 'co2-welding' && (
              <ResultList
                rows={[
                  ['Heat Input (Q)', `${weldCalc.heatInputKjMm.toFixed(2)} kJ/mm`],
                  ['Travel Speed', `${weldCalc.speedMmS.toFixed(2)} mm/s`],
                  ['Arc Power', `${weldCalc.powerKw.toFixed(2)} kW`],
                  ['Weld Check', weldCalc.safeRange],
                ]}
                totalUsd={weldCalc.totalUsd}
              />
            )}

            {active === 'gearbox-overhaul' && (
              <ResultList
                rows={[
                  ['Labour Subtotal', formatUsd(gearboxCalc.laborUsd)],
                  ['Oil Fill Cost', formatUsd(gearboxCalc.oilUsd)],
                  ['Target Backlash', `${gearboxCalc.recommendedBacklashMm.toFixed(2)}–${gearboxCalc.maxBacklashMm.toFixed(2)} mm`],
                ]}
                totalUsd={gearboxCalc.totalUsd}
              />
            )}

            {active === 'new-fabrication' && (
              <ResultList
                rows={[
                  ['Estimated Bucket Mass', `${fabCalc.totalMassKg.toFixed(0)} kg`],
                  ['Steel Plate Cost', formatUsd(fabCalc.steelCost)],
                  ['GET Teeth & Adapters', formatUsd(fabCalc.teethCost)],
                  ['Fabrication Labour', formatUsd(fabCalc.laborCost)],
                ]}
                totalUsd={fabCalc.totalUsd}
              />
            )}
          </div>

          <div className="flex items-center gap-2 pt-2">
            {permissions.canEditInvoices ? (
              <button
                type="button"
                onClick={pushCurrentToInvoice}
                className="flex-1 px-4 py-2.5 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                Add to Tax Invoice
                <ArrowUpRight className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex-1 px-4 py-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs text-center">
                Invoice drafting restricted for your role
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setBoreDia(110);
                setBoreLen(140);
                setBoreQty(4);
                setDistanceKm(185);
                setHxLenMm(3400);
                setHxWidMm(305);
                setHxThickMm(45);
                setWeldAmps(245);
                setWeldVolts(28);
              }}
              title="Reset defaults"
              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const CalcHeading: React.FC<{ title: string; formula: string }> = ({ title, formula }) => (
  <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
    <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">{formula}</p>
  </div>
);

const NumField: React.FC<{
  label: string;
  value: number;
  step?: number;
  onChange: (n: number) => void;
}> = ({ label, value, step = 1, onChange }) => (
  <div>
    <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">{label}</label>
    <input
      type="number"
      step={step}
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
    />
  </div>
);

const ResultList: React.FC<{ rows: Array<[string, string]>; totalUsd: number }> = ({ rows, totalUsd }) => (
  <div className="space-y-3">
    <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
      {rows.map(([label, val]) => (
        <div key={label} className="py-2.5 flex items-start justify-between gap-4">
          <dt className="text-slate-600 dark:text-slate-400">{label}</dt>
          <dd className="font-mono text-xs sm:text-sm font-medium tabular-nums text-right text-slate-900 dark:text-slate-100">
            {val}
          </dd>
        </div>
      ))}
    </dl>
    <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex items-baseline justify-between">
      <span className="text-sm font-medium text-slate-600 dark:text-slate-400">Estimated Quote (ex. VAT)</span>
      <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
        {formatUsd(totalUsd)}
      </span>
    </div>
  </div>
);
