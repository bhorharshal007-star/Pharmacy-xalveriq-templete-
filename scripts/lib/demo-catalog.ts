// FICTIONAL demonstration stock. Medicine names are common public generic/brand-style examples used only
// as inventory labels. Quantities, prices and manufacturers ("Demo Pharma ...") are invented. Not medical advice.
export interface DemoItem {
  sku: string;
  name: string;
  composition: string;
  strength: string;
  pack: string;
  form: string;
  manufacturer: string;
  quantity: number | null;
  mrp: string; // rupees, as it would appear in a billing export
}

const BASE: [string, string, string[], string, string][] = [
  // name, composition, strengths, form, pack template
  ['Paracetamol', 'Paracetamol', ['500 mg', '650 mg'], 'Tablet', '10 tablets'],
  ['Paracetamol Suspension', 'Paracetamol', ['125 mg/5 ml', '250 mg/5 ml'], 'Syrup', '60 ml'],
  ['Ibuprofen', 'Ibuprofen', ['200 mg', '400 mg'], 'Tablet', '10 tablets'],
  ['Cetirizine', 'Cetirizine Hydrochloride', ['5 mg', '10 mg'], 'Tablet', '10 tablets'],
  ['Levocetirizine', 'Levocetirizine Dihydrochloride', ['5 mg'], 'Tablet', '10 tablets'],
  ['Amoxicillin', 'Amoxicillin', ['250 mg', '500 mg'], 'Capsule', '10 capsules'],
  ['Azithromycin', 'Azithromycin', ['250 mg', '500 mg'], 'Tablet', '3 tablets'],
  ['Metformin', 'Metformin Hydrochloride', ['500 mg', '1000 mg'], 'Tablet', '15 tablets'],
  ['Glimepiride', 'Glimepiride', ['1 mg', '2 mg'], 'Tablet', '15 tablets'],
  ['Amlodipine', 'Amlodipine Besylate', ['5 mg', '10 mg'], 'Tablet', '15 tablets'],
  ['Telmisartan', 'Telmisartan', ['40 mg', '80 mg'], 'Tablet', '15 tablets'],
  ['Atorvastatin', 'Atorvastatin Calcium', ['10 mg', '20 mg'], 'Tablet', '15 tablets'],
  ['Pantoprazole', 'Pantoprazole Sodium', ['40 mg'], 'Tablet', '15 tablets'],
  ['Omeprazole', 'Omeprazole', ['20 mg'], 'Capsule', '15 capsules'],
  ['Ranitidine', 'Ranitidine', ['150 mg'], 'Tablet', '30 tablets'],
  ['Ondansetron', 'Ondansetron', ['4 mg'], 'Tablet', '10 tablets'],
  ['Domperidone', 'Domperidone', ['10 mg'], 'Tablet', '10 tablets'],
  ['Oral Rehydration Salts', 'Sodium Chloride, Potassium Chloride, Sodium Citrate, Dextrose', ['20.5 g'], 'Powder', '1 sachet'],
  ['Montelukast', 'Montelukast Sodium', ['10 mg'], 'Tablet', '10 tablets'],
  ['Salbutamol Inhaler', 'Salbutamol', ['100 mcg/dose'], 'Inhaler', '200 doses'],
  ['Losartan', 'Losartan Potassium', ['25 mg', '50 mg'], 'Tablet', '15 tablets'],
  ['Thyroxine', 'Levothyroxine Sodium', ['25 mcg', '50 mcg', '100 mcg'], 'Tablet', '100 tablets'],
  ['Vitamin D3', 'Cholecalciferol', ['60000 IU'], 'Capsule', '4 capsules'],
  ['Calcium with Vitamin D3', 'Calcium Carbonate, Cholecalciferol', ['500 mg'], 'Tablet', '15 tablets'],
  ['Folic Acid', 'Folic Acid', ['5 mg'], 'Tablet', '30 tablets'],
  ['Iron and Folic Acid', 'Ferrous Ascorbate, Folic Acid', ['100 mg'], 'Tablet', '10 tablets'],
  ['Multivitamin', 'Multivitamin and Multimineral', ['—'], 'Capsule', '15 capsules'],
  ['Cough Syrup', 'Dextromethorphan Hydrobromide', ['10 mg/5 ml'], 'Syrup', '100 ml'],
  ['Antacid Gel', 'Aluminium Hydroxide, Magnesium Hydroxide', ['—'], 'Syrup', '170 ml'],
  ['Clotrimazole Cream', 'Clotrimazole', ['1% w/w'], 'Cream', '15 g'],
  ['Povidone Iodine Ointment', 'Povidone Iodine', ['5% w/w'], 'Ointment', '15 g'],
  ['Diclofenac Gel', 'Diclofenac Diethylamine', ['1.16% w/w'], 'Gel', '30 g'],
  ['Ciprofloxacin Eye Drops', 'Ciprofloxacin', ['0.3% w/v'], 'Drops', '5 ml'],
  ['Carboxymethylcellulose Eye Drops', 'Carboxymethylcellulose Sodium', ['0.5% w/v'], 'Drops', '10 ml'],
  ['Insulin Glargine', 'Insulin Glargine', ['100 IU/ml'], 'Injection', '3 ml cartridge'],
  ['Aspirin', 'Acetylsalicylic Acid', ['75 mg', '150 mg'], 'Tablet', '14 tablets'],
  ['Clopidogrel', 'Clopidogrel', ['75 mg'], 'Tablet', '15 tablets'],
  ['Metoprolol', 'Metoprolol Succinate', ['25 mg', '50 mg'], 'Tablet', '15 tablets'],
  ['Prednisolone', 'Prednisolone', ['5 mg', '10 mg'], 'Tablet', '10 tablets'],
  ['Doxycycline', 'Doxycycline', ['100 mg'], 'Capsule', '10 capsules'],
  ['Albendazole', 'Albendazole', ['400 mg'], 'Tablet', '1 tablet'],
  ['Zinc', 'Zinc Sulphate', ['20 mg'], 'Tablet', '10 tablets'],
  ['Hand Sanitiser', 'Ethyl Alcohol', ['70% v/v'], 'Liquid', '100 ml'],
  ['Bandage Roll', '—', ['10 cm'], 'Surgical', '1 roll'],
  ['Digital Thermometer', '—', ['—'], 'Device', '1 unit'],
];
const MFRS = ['Demo Pharma Labs', 'Sample Remedies Ltd (fictional)', 'Example Healthcare (fictional)', 'Placeholder Lifesciences (fictional)'];

/** Deterministic pseudo-random so demo data is reproducible. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
}

export function demoCatalog(): DemoItem[] {
  const r = rng(42);
  const out: DemoItem[] = [];
  let n = 1;
  for (const [name, composition, strengths, form, pack] of BASE) {
    for (const strength of strengths) {
      const mfrs = out.length % 2 === 0 ? MFRS.slice(0, 2) : MFRS.slice(0, 1);
      for (const manufacturer of mfrs) {
        const roll = r();
        const quantity = roll < 0.08 ? 0 : roll < 0.15 ? null : roll < 0.3 ? Math.floor(r() * 9) + 1 : Math.floor(r() * 200) + 11;
        const mrp = (Math.floor(r() * 16500) / 100 + 15).toFixed(2); // fictional, plausible retail band
        out.push({
          sku: `DEMO-${String(n++).padStart(4, '0')}`,
          name,
          composition: composition === '—' ? '' : composition,
          strength: strength === '—' ? '' : strength,
          pack,
          form,
          manufacturer,
          quantity,
          mrp,
        });
      }
    }
  }
  for (const suffix of ['A','B']) out.push({
    sku:'SAMPLE-500-'+suffix, name:'Sample Brand 500', composition:'Each tablet contains paracetamol 500 mg',
    strength:'500 mg', pack:'10 tablets', form:'Tablet', manufacturer:'Example Pharma '+suffix,
    quantity:suffix==='A'?20:3, mrp:''
  });
  return out;
}

export const DEMO_PROFILE = {
  business_name: 'Sharma Medical Store — Demo',
  business_name_hi: 'शर्मा मेडिकल स्टोर — डेमो',
  tagline: 'Your neighbourhood pharmacy. (Fictional demonstration store)',
  tagline_hi: 'आपकी पड़ोस की फार्मेसी। (काल्पनिक प्रदर्शन स्टोर)',
  address_line: '12 Example Market Road (fictional address)',
  address_line_hi: '12 उदाहरण मार्केट रोड (काल्पनिक पता)',
  city: 'Sample Nagar',
  district: 'Demo District',
  state: 'Uttar Pradesh',
  pincode: '000000',
  phone: '+91 00000 00000',
  whatsapp: '+91 00000 00000',
  email: 'demo@example.invalid',
  hours: [
    { days: 'Monday – Saturday', open: '08:30', close: '21:30' },
    { days: 'Sunday', open: '09:00', close: '14:00' },
  ],
  services: ['Medicine availability enquiry', 'Wellness and personal care products', 'Surgical and first-aid items'],
  about:
    'This is a fictional medical store created to demonstrate the Xalveriq Pharmacy Solutions website and owner dashboard. All names, numbers and stock details are sample data.',
  about_hi:
    'यह Xalveriq Pharmacy Solutions वेबसाइट और मालिक डैशबोर्ड दिखाने के लिए बनाया गया एक काल्पनिक मेडिकल स्टोर है। सभी नाम, नंबर और स्टॉक विवरण नमूना डेटा हैं।',
};

export const DEFAULT_CHECKLIST: [string, string][] = [
  ['business_identity', 'Business name and address shown'],
  ['opening_hours', 'Opening hours shown'],
  ['drug_licence', 'Drug licence details shown (as authorised by owner)'],
  ['pharmacist', 'Registered pharmacist details shown (as authorised by owner)'],
  ['stock_list', 'Medicine availability list published and kept current'],
  ['contact', 'Contact details shown'],
  ['circular_verification', 'Applicable state/FSDA directions independently verified (original circular and amendments)'],
];
