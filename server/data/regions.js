/**
 * Currency -> region lookup used for the region filter in the UI.
 * "EAC" marks East African Community currencies (also counted as Africa).
 */
const REGIONS = {
  Africa:
    'DZD AOA BWP BIF CVE XAF KMF CDF DJF EGP ERN SZL ETB GMD GHS GNF KES LSL LRD LYD MGA MWK MRU MUR MAD MZN NAD NGN RWF STN SCR SLE SLL SOS ZAR SSP SDG TZS UGX XOF TND ZMW ZWL ZWG',
  Europe:
    'ALL BAM BGN BYN CHF CZK DKK EUR GBP HUF ISK MDL MKD NOK PLN RON RSD RUB SEK TRY UAH GIP FOK GGP IMP JEP',
  Americas:
    'ARS AWG BBD BMD BOB BRL BSD BZD CAD CLP COP CRC CUP DOP GTQ GYD HNL HTG JMD KYD MXN NIO PAB PEN PYG SRD TTD USD UYU VES XCD ANG CUC XCG',
  'Asia-Pacific':
    'AFN AMD AZN BDT BND BTN CNY GEL HKD IDR INR JPY KGS KHR KPW KRW KZT LAK LKR MMK MNT MOP MVR MYR NPR PHP PKR SGD THB TJS TMT TWD UZS VND AUD NZD FJD PGK SBD TOP VUV WST XPF KID TVD',
  'Middle East': 'AED BHD ILS IQD IRR JOD KWD LBP OMR QAR SAR SYP YER',
};

export const EAC = new Set(['RWF', 'KES', 'UGX', 'TZS', 'BIF', 'SSP', 'CDF', 'SOS']);

const LOOKUP = new Map();
for (const [region, codes] of Object.entries(REGIONS)) {
  for (const code of codes.split(' ')) LOOKUP.set(code, region);
}

export function regionOf(code) {
  return LOOKUP.get(code) ?? 'Other';
}

export const REGION_NAMES = [...Object.keys(REGIONS), 'Other'];
