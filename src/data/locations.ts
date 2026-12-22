export interface CountryLocationOption {
  country: string;
  cities: string[];
}

export const LOCATION_COUNTRIES: CountryLocationOption[] = [
  {
    country: 'Myanmar',
    cities: ['Yangon', 'Mandalay', 'Naypyidaw', 'Taunggyi', 'Mawlamyine', 'Bago', 'Pathein'],
  },
  {
    country: 'Thailand',
    cities: ['Bangkok', 'Chiang Mai', 'Phuket', 'Nonthaburi', 'Chonburi', 'Hat Yai'],
  },
  {
    country: 'Singapore',
    cities: ['Singapore'],
  },
  {
    country: 'Japan',
    cities: ['Tokyo', 'Osaka', 'Yokohama', 'Nagoya', 'Fukuoka', 'Sapporo'],
  },
  {
    country: 'South Korea',
    cities: ['Seoul', 'Busan', 'Incheon', 'Daegu', 'Suwon'],
  },
  {
    country: 'China',
    cities: ['Guangzhou', 'Shenzhen', 'Shanghai', 'Beijing', 'Kunming', 'Chengdu'],
  },
  {
    country: 'United States',
    cities: ['Los Angeles', 'New York', 'San Francisco', 'Seattle', 'Chicago', 'Houston'],
  },
  {
    country: 'Germany',
    cities: ['Frankfurt', 'Berlin', 'Munich', 'Hamburg', 'Cologne'],
  },
  {
    country: 'Malaysia',
    cities: ['Kuala Lumpur', 'Penang', 'Johor Bahru', 'Subang Jaya'],
  },
  {
    country: 'United Kingdom',
    cities: ['London', 'Manchester', 'Birmingham', 'Edinburgh'],
  },
  {
    country: 'Australia',
    cities: ['Sydney', 'Melbourne', 'Brisbane', 'Perth'],
  },
  {
    country: 'Other',
    cities: [],
  },
];

export function getCitiesForCountry(country: string): string[] {
  const match = LOCATION_COUNTRIES.find((c) => c.country === country);
  return match ? match.cities : [];
}
