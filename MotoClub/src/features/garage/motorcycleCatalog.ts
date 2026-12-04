// A small offline starter list, not a complete catalogue or a year/market compatibility guide.
// Names checked against manufacturer catalogues; extend these entries without changing the API.
export const motorcycleCatalog: ReadonlyArray<{ make: string; models: readonly string[]; source: string }> = [
  { make: 'Aprilia', models: ['RS 660', 'RSV4', 'Tuono 660', 'Tuono V4'], source: 'https://www.aprilia.com/it_IT/configurator/rs-660/' },
  { make: 'BMW', models: ['F 900 R', 'F 900 GS', 'R 1300 GS', 'S 1000 R', 'S 1000 RR'], source: 'https://configurator.bmw-motorrad.com/index_en_US.html' },
  { make: 'Ducati', models: ['DesertX', 'Diavel V4', 'Monster', 'Multistrada V4', 'Panigale V4'], source: 'https://www.ducati.com/us/en/bikes' },
  { make: 'Harley-Davidson', models: ['Fat Boy', 'Road Glide', 'Sportster S', 'Street Bob', 'Street Glide'], source: 'https://www.harley-davidson.com/us/en/motorcycles/index.html' },
  { make: 'Honda', models: ['CB500F', 'CB650R', 'CBR600RR', 'CBR1000RR', 'Gold Wing'], source: 'https://powersports.honda.com/motorcycle' },
  { make: 'Husqvarna', models: ['Norden 901', 'Svartpilen 401', 'Svartpilen 801', 'Vitpilen 401', 'Vitpilen 801'], source: 'https://www.husqvarna-motorcycles.com/en-us/models/naked.html' },
  { make: 'Kawasaki', models: ['Ninja 650', 'Ninja ZX-6R', 'Versys 650', 'Z650', 'Z900'], source: 'https://www.kawasaki.eu/en/Motorcycles.html' },
  { make: 'KTM', models: ['250 Duke', '390 Duke', '790 Duke', '990 Duke', '1390 Super Duke R'], source: 'https://www.ktm.com/en-us/models/naked-bike.html' },
  { make: 'Royal Enfield', models: ['Bullet 350', 'Classic 350', 'Continental GT 650', 'Himalayan 450', 'Meteor 350'], source: 'https://www.royalenfield.com/us/en/motorcycles/' },
  { make: 'Suzuki', models: ['GSX-R600', 'GSX-R750', 'Hayabusa', 'SV650', 'V-Strom 650'], source: 'https://www.globalsuzuki.com/motorcycle/smgs/products/' },
  // Tiger models: https://triumph-mediakits.com/en/news-articles/triumph-releases-first-look-at-four-new-models-for-2027.html
  { make: 'Triumph', models: ['Street Triple 765', 'Tiger 900', 'Tiger 1200', 'Trident 660'], source: 'https://www.triumphmotorcycles.com/motorcycles/roadsters' },
  { make: 'Yamaha', models: ['MT-03', 'MT-07', 'MT-09', 'YZF-R1', 'YZF-R3', 'YZF-R7'], source: 'https://www.yamahamotorsports.com/motorcycles' },
]
