// Run: node frontend/src/lib/ocrLocation.test.mjs
import assert from "node:assert/strict";
import { parseStampText } from "./ocrLocation.js";

const cases = [
  {
    name: "GPS Map Camera, address wrapped over two lines (real photo, Sinhgad Rd)",
    text: `GPS Map Camera\nPune, Maharashtra, India\n6, Sinhgad Rd, Nanded Fata, Pandurang Industrial\nArea, Shivane, Pune, Maharashtra 411041, India\nLat 18.464608° Long 73.81588°\nFriday, 09/10/2026 05:34 PM GMT +05:30`,
    want: { lat: 18.464608, lng: 73.81588, city: "Pune", state: "Maharashtra", pincode: "411041",
            area: "Sinhgad Rd, Nanded Fata, Pandurang Industrial Area, Shivane", locality: "Shivane", road: "Sinhgad Rd" },
  },
  {
    name: "degree sign read as a digit, junk around lines",
    text: `» Pune, Maharashtra, India |\n' 6, Sinhgad Rd, Nanded Fata, Pandurang Industrial=\nag Area, Shivane, Pune, Maharashtra 411041, India\n) Lat 18.4646080 Long 73.815889\n~ Friday, 09/10/2026 05:34 PM GMT +05:30`,
    want: { lat: 18.464608, lng: 73.815889, city: "Pune", pincode: "411041", locality: "Shivane" },
  },
  {
    name: "Pimpri-Chinchwad address stays Pimpri-Chinchwad",
    text: `Pimpri-Chinchwad, Maharashtra, India\nJ4R4+mvx, Bhosari Alandi Rd, Near Gawali Garden, Sambhaji\nNagar, Bhosari, Pimpri-Chinchwad, Maharashtra 411039, India\nLat 18.624281° Long 73.857701°\nWednesday, 07/10/2026 03:55 PM GMT +05:30`,
    want: { lat: 18.624281, lng: 73.857701, city: "Pimpri-Chinchwad", pincode: "411039",
            area: "Bhosari Alandi Rd, Near Gawali Garden, Sambhaji Nagar, Bhosari", locality: "Bhosari" },
  },
  {
    name: "title line not read (small photo): city taken from the address",
    text: `Area, Shivane, Pune, Maharashtra 411041, India\nLat 18.464608° Long 73.81588°`,
    want: { lat: 18.464608, lng: 73.81588, city: "Pune", state: "Maharashtra", pincode: "411041", locality: "Shivane" },
  },
  {
    name: "map thumbnail noise in front of the title and address (bug reported 10 Dec)",
    text: `A ae a Cs SE AER AS Sn A\nRk AMER Ote Pune, Maharashtra, India\ntb wie 6, Sinhgad Rd, Nanded Fata, Pandurang Industrial\nArea, Shivane, Pune, Maharashtra 411041, India\nve G Lat 18.464608° Long 73.81588°`,
    want: { lat: 18.464608, lng: 73.81588, city: "Pune", locality: "Shivane",
            area: "Sinhgad Rd, Nanded Fata, Pandurang Industrial Area, Shivane" },
  },
  {
    name: "'Lat' label garbled by OCR",
    text: `Mumbai, Maharashtra, India\nLinking Rd, Bandra West, Mumbai, Maharashtra 400050, India\nWat 19.060123° Long 72.836456°`,
    want: { lat: 19.060123, lng: 72.836456, city: "Mumbai", area: "Linking Rd, Bandra West", road: "Linking Rd" },
  },
  {
    name: "labelled with hemispheres",
    text: `Latitude: 12.971599 N  Longitude: 77.594566 E\nBengaluru, Karnataka, India`,
    want: { lat: 12.971599, lng: 77.594566, city: "Bengaluru", state: "Karnataka" },
  },
];

let failed = 0;
for (const c of cases) {
  const got = parseStampText(c.text) || {};
  try {
    for (const [k, v] of Object.entries(c.want)) assert.equal(got[k], v, `${k}: got ${JSON.stringify(got[k])}, want ${JSON.stringify(v)}`);
    console.log("ok  ", c.name);
  } catch (e) {
    failed++; console.log("FAIL", c.name, "\n     ", e.message);
  }
}
if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log("all passed");
