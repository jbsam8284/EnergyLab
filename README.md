# EnergyLab

Work out what electricity really costs you and what solar, a battery or an electric vehicle would save. EnergyLab turns a list of appliances or a KSEB bill into units and rupees, works out the bill slab by slab on any tariff, models rooftop solar month by month over 25 years with net metering, subsidy, panel ageing and tariff rises, sizes an inverter battery for a power cut, and compares the running cost of any two to four options (electric or petrol, grid or solar). Every result comes with a plain-language conclusion and charts, on screen and in the report. It runs entirely in the browser: no server, no database, no sign-in. Studies are saved on the device (browser storage) and can be saved to and opened from a file.

## What it does

- Use: list appliances with watts, number and hours a day (22 common appliances to pick from, with typical wattage and hours), or enter the units from your bill, monthly or for KSEB's two-month bill. Shows units a month, day and year, and which appliances use the most.
- Bill: any slab tariff, telescopic or non-telescopic above a limit (as KSEB does above 250 units), with fixed charges by band or per kW, electricity duty, fuel surcharge and meter rent. KSEB domestic, commercial and agricultural tariffs are built in; pick "One rate for every unit" or edit the slabs for any other state. Shows the average cost of a unit, what each unit you save takes off the bill, and warns when you are close to a slab edge where one more unit raises the whole bill.
- Solar: system size, cost per kW, the PM Surya Ghar subsidy (or none, or your own figure), month-by-month sunshine for Kerala or your own figures, net metering (surplus banked through the settlement year and paid at the export rate) or net billing, panel output falling each year, tariff rise, upkeep, inverter replacement and the value of money. Gives cost after subsidy, saving in year 1, simple and discounted payback, 25-year saving, net present value, internal rate of return, cost of a solar unit, roof area and carbon dioxide avoided. Charts: units used and made each month, bill before and after solar, money back over the years, which size pays best, and what matters most for the payback.
- Backup: battery voltage, capacity and number, lead-acid (tubular or flat plate) or lithium, depth of discharge, inverter efficiency and size. Gives backup time for the things you keep on in a power cut, the battery you need for a cut of a given length, whether the inverter can carry the load, and how long and how many units it takes to recharge. Lead-acid capacity falls at high current (Peukert's law), which is included.
- Compare: two to four options, each on grid electricity, petrol, diesel, solar or none, with price, subsidy, energy use, upkeep and part replacements. Electricity can be charged at the extra it really adds to your home bill on your tariff, or at a flat rate. Gives running cost per km or per hour, cost a month, total and present value over the years, when the dearer option makes up its price, and carbon dioxide.
- Real-life examples with realistic Kerala values: rooftop solar for a home, inverter backup in a power cut, a shop's bill and solar, electric or petrol scooter, farm pump on electricity or solar, and a blank study.
- Every result also comes in plain words, on screen and in the report.
- Report as a single web page to download, or print and save as PDF. Figures as a CSV file for spreadsheets. Studies saved and opened as JSON files.
- Installs as an app on phones and computers and works offline. Light and dark themes.

## Files

- `index.html` the page
- `js/energy.js` all the maths: bills, solar year by year, payback, NPV and IRR, battery backup, running-cost comparison (no page code; can be tested on its own with Node)
- `js/charts.js` the charts (plain SVG, no chart library)
- `js/templates.js` tariffs, sunshine figures, appliance list and the ready-made examples
- `js/app.js` screens, saving, reports
- `css/app.css`, `css/report.css` styles
- `sw.js` offline support; `manifest.webmanifest` and `icons/` for installing


## Where the default figures come from

The defaults are realistic starting points, checked in December 2026. Tariffs, prices and subsidies change, so check them against your own bill, quote or the latest order before relying on a result. Every figure can be changed in the app.

- KSEB domestic tariff LT-I, 1 April 2025 to 31 March 2027: KSEB tariff page (kseb.in) and the KSERC schedule of tariff (erckerala.org). Telescopic up to 250 units a month (₹3.35 to ₹8.50), non-telescopic above (₹6.75 to ₹9.20), fixed charge by band for single and three phase.
- KSEB commercial LT-VII(A) and agricultural LT-V(A): KSERC schedule of tariff. The agricultural default uses the line for pumping for coconut, areca nut, pepper and similar crops (₹2.40 a unit and ₹20 a kW a month); check which line applies to your connection.
- Electricity duty 10% of the energy charge and meter rent ₹6 (single phase) or ₹15 (three phase) a month: KSEB frequently asked questions. The fuel surcharge changes month to month; the default is 10 paise a unit.
- Net metering export rate ₹2.79 a unit for new prosumers (₹3.08 for existing ones), from the KSERC Renewable Energy Regulations 2025 as reported by solar installers; parts of these regulations were stayed by the High Court, so check the rate in force.
- PM Surya Ghar subsidy for homes: ₹30,000 a kW for the first 2 kW, ₹18,000 for the third, at most ₹78,000 (pmsuryaghar.gov.in, as reported by SolarSquare and GreenTechLead, October 2026). Installed cost about ₹62,000 a kW for a home and ₹58,000 a kW for a larger commercial system, from Kerala price reports for 2026.
- Solar output for Kerala: PVGIS-ERA5 monthly figures for Thiruvananthapuram (European Commission Joint Research Centre, via jasper.solar), 10° tilt, 14% system losses, about 4.1 units per kW per day over the year.
- Petrol ₹108.60 a litre in Kottayam (GoodReturns, 16 December 2026).
- Electric scooter: TVS iQube 2.3 kWh, about ₹1.2 lakh on road (DriveSpark). Petrol scooter: Honda Activa, about ₹1.01 lakh on road and 46.89 km a litre in Autocar India's test.
- Inverter battery: 150 Ah tubular battery ₹15,000 to ₹18,000 (Lento India, December 2025).
- Solar pump: PM-KUSUM component B, 30% central and 30% state subsidy, farmer pays 40% (scheme guidelines as reported by Franchise India, September 2026). The price of ₹2.9 lakh for a 5 HP pump is an estimate; check the current rate with ANERT.
- Grid carbon dioxide about 0.72 kg a unit: Central Electricity Authority CO2 Baseline Database.

## Methods

- Net present value and internal rate of return as in standard engineering economics, with the money spent in year 0 and savings at the end of each year.
- Solar: a 12-month simulation each year from April (the KSEB settlement year), with surplus units banked month to month and the unused balance paid at the export rate at the end of March.
- Battery: Peukert's law for lead-acid capacity at high current, with the 20-hour rating as reference; lithium taken as linear.
- Electricity for an electric vehicle or pump on a home tariff is priced at the bill with the extra units minus the bill without them, so slab jumps and fixed charge bands are counted.
