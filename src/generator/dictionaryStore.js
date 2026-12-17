import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

const SEED_DICTIONARIES = {
  first_name: [
    'Aarav', 'Liam', 'Sophia', 'Maya', 'Noah', 'Olivia', 'Ethan', 'Zara',
    'Lucas', 'Amelia', 'Mateo', 'Priya', 'Daniel', 'Chloe', 'Arjun', 'Hannah',
    'Leo', 'Nora', 'Caleb', 'Elena', 'Owen', 'Grace', 'Julian', 'Aria',
    'Mason', 'Layla', 'Elijah', 'Scarlett', 'Logan', 'Victoria', 'Aiden', 'Madison',
    'James', 'Luna', 'Benjamin', 'Penelope', 'Henry', 'Riley', 'Alexander', 'Zoey',
    'Sebastian', 'Stella', 'Jack', 'Hazel', 'Samuel', 'Aurora', 'David', 'Savannah',
    'Joseph', 'Audrey', 'Carter', 'Brooklyn', 'Wyatt', 'Bella', 'John', 'Claire',
    'Luke', 'Skylar', 'Dylan', 'Lucy', 'Grayson', 'Paisley', 'Isaac', 'Everly',
    'Gabriel', 'Anna', 'Anthony', 'Caroline', 'Jaxon', 'Nova', 'Lincoln', 'Genesis',
    'Joshua', 'Emilia', 'Christopher', 'Kennedy', 'Andrew', 'Samantha', 'Theodore', 'Mila',
    'Rohan', 'Ananya', 'Vikram', 'Diya', 'Kabir', 'Meera', 'Aditya', 'Kavya',
    'Siddharth', 'Neha', 'Kenji', 'Yuki', 'Haruto', 'Sakura', 'Sora', 'Hina',
    'Felix', 'Clara', 'Jonas', 'Freya', 'Lukas', 'Emilie', 'Hugo', 'Camille',
    'Nathan', 'Natalie', 'Ryan', 'Leah', 'Adrian', 'Zoe', 'Christian', 'Violet',
    'Hunter', 'Lillian', 'Connor', 'Addison', 'Eli', 'Eleanor', 'Ezra', 'Willow',
    'Aaron', 'Paislee', 'Charles', 'Kinsley', 'Thomas', 'Naomi', 'Nolan', 'Aaliyah',
    'Jeremiah', 'Elena', 'Cameron', 'Sarah', 'Josiah', 'Ariana', 'Colton', 'Allison',
    'Jordan', 'Gabriella', 'Brayden', 'Alice', 'Nicholas', 'Madelyn', 'Robert', 'Cora',
    'Angel', 'Ruby', 'Hudson', 'Eva', 'Easton', 'Serenity', 'Miles', 'Autumn',
    'Ishaan', 'Aadhya', 'Vihaan', 'Saanvi', 'Reyansh', 'Myra', 'Vivaan', 'Anika'
  ],
  last_name: [
    'Patel', 'Johnson', 'Williams', 'Garcia', 'Miller', 'Davis', 'Chen', 'Kim',
    'Anderson', 'Taylor', 'Thomas', 'Hernandez', 'Moore', 'Martin', 'Jackson', 'Thompson',
    'White', 'Lopez', 'Lee', 'Walker', 'Hall', 'Allen', 'Young', 'King',
    'Wright', 'Scott', 'Torres', 'Nguyen', 'Hill', 'Flores', 'Green', 'Adams',
    'Nelson', 'Baker', 'Rivera', 'Campbell', 'Mitchell', 'Carter', 'Roberts', 'Gomez',
    'Phillips', 'Evans', 'Turner', 'Diaz', 'Parker', 'Cruz', 'Edwards', 'Collins',
    'Reyes', 'Stewart', 'Morris', 'Morales', 'Murphy', 'Cook', 'Rogers', 'Gutierrez',
    'Ortiz', 'Morgan', 'Cooper', 'Peterson', 'Bailey', 'Reed', 'Kelly', 'Howard',
    'Sharma', 'Verma', 'Nair', 'Reddy', 'Iyer', 'Mehta', 'Kapoor', 'Malhotra',
    'Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Yamamoto', 'Nakamura',
    'Mueller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker',
    'Dubois', 'Laurent', 'Simon', 'Michel', 'Lefevre', 'Leroy', 'Roux', 'Moreau',
    'Ramos', 'Kimura', 'Bhatia', 'Kulkarni', 'Desai', 'Joshi', 'Chopra', 'Bose',
    'Ward', 'Cox', 'Richardson', 'Wood', 'Watson', 'Brooks', 'Bennett', 'Gray',
    'James', 'Reyes', 'Hughes', 'Price', 'Myers', 'Long', 'Foster', 'Sanders',
    'Ross', 'Powell', 'Sullivan', 'Russell', 'Jenkins', 'Perry', 'Butler', 'Barnes',
    'Fisher', 'Henderson', 'Coleman', 'Simmons', 'Patterson', 'Jordan', 'Reynolds', 'Hamilton',
    'Graham', 'Wallace', 'Woods', 'Cole', 'West', 'Hayes', 'Chavez', 'Gibson'
  ],
  domain: [
    'example.com', 'acme.io', 'northwind.org', 'contoso.net', 'globex.dev', 'initech.co',
    'cloudmail.io', 'enterprise.org', 'datapulse.net', 'velox.dev', 'summit.co', 'horizon.io',
    'novatech.org', 'meridian.net', 'kestrel.dev', 'stratos.co'
  ],
  street: [
    'Oak Street', 'Maple Avenue', 'Cedar Lane', 'Pine Road', 'Main Street',
    'Park Boulevard', 'Elm Drive', 'Market Street', 'Sunset Way', 'River Road',
    'Lakeview Drive', 'Highland Avenue', 'Chestnut Street', 'Walnut Lane', 'Birch Court',
    'Willow Way', 'Spruce Terrace', 'Franklin Street', 'Lincoln Boulevard', 'Madison Avenue',
    'Broad Street', 'Harbor Drive', 'Summit Road', 'Valley View Lane', 'Forest Parkway'
  ],
  company: [
    'Acme Corp', 'Northwind Traders', 'Globex Systems', 'Initech Labs', 'Stark Analytics',
    'Wayne Logistics', 'Horizon Cloud', 'Apex Dynamics', 'Summit Retail', 'Vanguard Data',
    'Vertex Technologies', 'Stratos Solutions', 'Meridian Group', 'Catalyst Ventures',
    'Nimbus Industries', 'Pulse Holdings', 'Quantum Systems', 'Cobalt Labs'
  ],
  industry: [
    'Healthcare & Life Sciences', 'Information Technology', 'Financial Services',
    'E-Commerce & Retail', 'Manufacturing', 'Telecommunications', 'Cloud Computing',
    'Biotechnology', 'Pharmaceuticals', 'Automotive', 'Aerospace & Defense',
    'Logistics & Supply Chain', 'Real Estate', 'Renewable Energy', 'Cybersecurity',
    'EdTech & Education', 'Hospitality & Tourism', 'Media & Entertainment', 'Insurance',
    'Legal Services', 'Management Consulting', 'Agriculture & FoodTech',
    'Construction & Engineering', 'Consumer Goods', 'Dental & Medical Clinics',
    'Semiconductors', 'Artificial Intelligence', 'FinTech', 'InsurTech', 'MedTech',
    'SaaS & Enterprise Software', 'Data Analytics', 'Banking & Capital Markets',
    'Transportation & Mobility', 'Mining & Metals', 'Chemicals & Materials',
    'Architecture & Design', 'Digital Marketing', 'Human Resources & Staffing',
    'Non-Profit & Social Impact', 'Government & Public Sector', 'Sports & Wellness'
  ],
  department: [
    'Engineering', 'Product', 'Sales', 'Marketing', 'Finance', 'Operations',
    'Human Resources', 'Customer Support', 'Security', 'Data Science',
    'Platform Infrastructure', 'Quality Assurance', 'Legal', 'Procurement',
    'Business Intelligence', 'Enterprise Architecture', 'DevOps', 'Design'
  ],
  job_title: [
    'Software Engineer', 'Senior Software Engineer', 'Staff Engineer', 'Product Manager',
    'Data Analyst', 'Data Scientist', 'Account Executive', 'Operations Lead',
    'Solutions Architect', 'Financial Analyst', 'UX Designer', 'Engineering Manager',
    'Support Specialist', 'DevOps Engineer', 'Security Analyst', 'QA Engineer',
    'Database Administrator', 'Technical Program Manager', 'Business Analyst', 'Systems Architect'
  ],
  product_adj: [
    'Pro', 'Ultra', 'Smart', 'Compact', 'Wireless', 'Ergonomic', 'Classic', 'Essential',
    'Studio', 'Aero', 'Precision', 'Modular', 'Hybrid', 'Stealth', 'Titan', 'Nano',
    'Prime', 'Apex', 'Core', 'Elite', 'Flex', 'Glide', 'Nova', 'Pulse'
  ],
  product_noun: [
    'Keyboard', 'Monitor', 'Headphones', 'Backpack', 'Desk Lamp', 'Laptop Stand',
    'Webcam', 'Docking Station', 'Mouse', 'Microphone', 'Speaker', 'Notebook',
    'Router', 'SSD Drive', 'USB Hub', 'Power Bank', 'Monitor Arm', 'Audio Interface',
    'Tablet Case', 'Stylus Pen', 'Chair', 'Standing Desk', 'Surge Protector', 'Cable Kit'
  ],
  category: [
    'Electronics', 'Accessories', 'Office', 'Audio', 'Storage', 'Networking',
    'Software', 'Furniture', 'Peripherals', 'Displays', 'Power', 'Mobile',
    'Smart Home', 'Workstation', 'Cables', 'Security'
  ],
  status: ['ACTIVE', 'PENDING', 'COMPLETED', 'INACTIVE'],
  currency: ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'JPY', 'CHF', 'SGD'],
  lorem_phrase: [
    'Standard enterprise order processed via automated pipeline.',
    'Verified account record synced with primary directory.',
    'Scheduled maintenance and quarterly audit review completed.',
    'Priority fulfillment requested by regional operations team.',
    'Updated billing configuration and notification preferences.',
    'Initial onboarding completed with default workspace settings.',
    'Automated compliance verification passed without exceptions.',
    'Cross-region inventory allocation confirmed for dispatch.',
    'Customer tier upgraded following annual volume review.',
    'Batch reconciliation completed with zero ledger variance.'
  ],
  // Domain-specific healthcare / clinic dictionaries
  diagnosis: [
    'Dental Caries (Class I)', 'Gingivitis (Chronic)', 'Periodontitis (Localized)',
    'Impacted Third Molar', 'Enamel Erosion', 'Apical Abscess', 'Bruxism',
    'Tooth Sensitivity (Dentin)', 'Cracked Tooth Syndrome', 'Pericoronitis'
  ],
  procedure: [
    'Comprehensive Oral Exam', 'Prophylaxis Cleaning', 'Composite Resin Filling',
    'Root Canal Therapy', 'Porcelain Crown Placement', 'Simple Tooth Extraction',
    'Digital Panoramic X-Ray', 'Scaling and Root Planing', 'Dental Implant Consult',
    'Fluoride Varnish Treatment'
  ],
  allergy: [
    'None Known', 'Penicillin', 'Latex', 'Lidocaine', 'Sulfa Drugs',
    'Ibuprofen', 'Aspirin', 'Codeine', 'Amoxicillin', 'Pollen'
  ],
  medication: [
    'None', 'Amoxicillin 500mg', 'Ibuprofen 400mg', 'Acetaminophen 500mg',
    'Chlorhexidine Rinse 0.12%', 'Metronidazole 400mg', 'Azithromycin 250mg',
    'Naproxen 250mg', 'Fluoride Gel 1.1%'
  ],
  blood_type: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
  insurance_provider: [
    'Delta Dental', 'Cigna Healthcare', 'MetLife Dental', 'Aetna', 'BlueCross BlueShield',
    'UnitedHealthcare', 'Guardian Life', 'Humana', 'Ameritas', 'Self-Pay'
  ],
  specialization: [
    'General Dentistry', 'Orthodontics', 'Endodontics', 'Periodontics',
    'Oral & Maxillofacial Surgery', 'Prosthodontics', 'Pediatric Dentistry', 'Cosmetic Dentistry'
  ]
};

const STREET_ROOTS = [
  'Oak', 'Maple', 'Cedar', 'Pine', 'Main', 'Park', 'Elm', 'Market', 'Sunset', 'River',
  'Lakeview', 'Highland', 'Chestnut', 'Walnut', 'Birch', 'Willow', 'Spruce', 'Franklin',
  'Lincoln', 'Madison', 'Broad', 'Harbor', 'Summit', 'Valley', 'Forest', 'Magnolia',
  'Sycamore', 'Ashford', 'Kensington', 'Bayside', 'Meadow', 'Ridge', 'Hillcrest', 'Brookside',
  'Spring', 'Cypress', 'Poplar', 'Hawthorne', 'Laurel', 'Hickory', 'Juniper', 'Redwood',
  'Alder', 'Aspen', 'Beacon', 'Belmont', 'Briarwood', 'Cambridge', 'Canterbury', 'Clover',
  'Colonial', 'Crestview', 'Devon', 'Dogwood', 'Emerald', 'Fairview', 'Fulton', 'Garden',
  'Glenwood', 'Grand', 'Greenwood', 'Hamilton', 'Heritage', 'Hollow', 'Independence', 'Jefferson',
  'King', 'Lafayette', 'Lake', 'Liberty', 'Linden', 'Mill', 'Monroe', 'Northgate',
  'Orchard', 'Overlook', 'Oxford', 'Parkside', 'Pebble', 'Pleasant', 'Prospect', 'Quail',
  'Riverview', 'Rolling', 'Rosewood', 'Saratoga', 'Sherwood', 'Silver', 'Somerset', 'Stone',
  'Timber', 'Union', 'Victoria', 'Washington', 'Westwood', 'Whispering', 'Windsor', 'Woodland'
];

const STREET_SUFFIXES = [
  'Street', 'Avenue', 'Boulevard', 'Drive', 'Lane', 'Road',
  'Court', 'Place', 'Way', 'Terrace', 'Parkway', 'Circle'
];

const STREET_DIRS = ['', '', '', 'N ', 'S ', 'E ', 'W ', 'NE ', 'NW ', 'SE ', 'SW '];

function createSeedRng(seed = 2026) {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically builds 10,000+ unique full names from the expanded first/last name pools.
 */
function buildFullNames(targetCount = 10500) {
  const firsts = [...new Set(SEED_DICTIONARIES.first_name)];
  const lasts = [...new Set(SEED_DICTIONARIES.last_name)];
  const rng = createSeedRng(104729);
  const seen = new Set();
  const out = [];

  // Deterministic stride across firsts x lasts for maximum variety
  const totalCombos = firsts.length * lasts.length;
  const step = 7919; // prime step coprime to most grid sizes
  let idx = 0;

  while (out.length < targetCount && out.length < totalCombos) {
    const f = firsts[Math.floor(idx / lasts.length) % firsts.length];
    const l = lasts[idx % lasts.length];
    const full = `${f} ${l}`;
    if (!seen.has(full)) {
      seen.add(full);
      out.push(full);
    }
    idx = (idx + step) % totalCombos;
    if (seen.size < out.length + 1 && idx === 0) break;
  }

  // Fill any remaining slots if needed
  for (let i = 0; i < firsts.length && out.length < targetCount; i++) {
    for (let j = 0; j < lasts.length && out.length < targetCount; j++) {
      const full = `${firsts[i]} ${lasts[j]}`;
      if (!seen.has(full)) {
        seen.add(full);
        out.push(full);
      }
    }
  }

  // Deterministic Fisher-Yates shuffle
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/**
 * Deterministically builds 10,000+ unique realistic street addresses.
 */
function buildAddresses(targetCount = 10500) {
  const rng = createSeedRng(339817);
  const seen = new Set();
  const out = [];

  while (out.length < targetCount) {
    const houseNum = 100 + Math.floor(rng() * 9899);
    const dir = STREET_DIRS[Math.floor(rng() * STREET_DIRS.length)];
    const root = STREET_ROOTS[Math.floor(rng() * STREET_ROOTS.length)];
    const suffix = STREET_SUFFIXES[Math.floor(rng() * STREET_SUFFIXES.length)];
    let addr = `${houseNum} ${dir}${root} ${suffix}`;
    if (rng() < 0.22) {
      const unitType = rng() < 0.6 ? 'Apt' : 'Suite';
      const unitNum = 100 + Math.floor(rng() * 899);
      addr += `, ${unitType} ${unitNum}`;
    }
    if (!seen.has(addr)) {
      seen.add(addr);
      out.push(addr);
    }
  }
  return out;
}

const COMPANY_ROOTS = [
  'Acme', 'Northwind', 'Globex', 'Initech', 'Stark', 'Wayne', 'Horizon', 'Apex',
  'Summit', 'Vanguard', 'Vertex', 'Stratos', 'Meridian', 'Catalyst', 'Nimbus', 'Pulse',
  'Quantum', 'Aether', 'Pinnacle', 'Cobalt', 'Atlas', 'Orion', 'Helios', 'Kestrel',
  'Pioneer', 'Nova', 'Solstice', 'Zenith', 'Obsidian', 'Veridian', 'Luminary', 'Crestline',
  'Redwood', 'BluePeak', 'Ironclad', 'Silverline', 'Clearwater', 'Brightpath', 'Keystone', 'Bridgewater',
  'Evergreen', 'Pacific', 'Atlantic', 'Continental', 'Polaris', 'Equinox', 'Vector', 'Matrix',
  'Synergy', 'Kinetic', 'Ascend', 'Elevate', 'CoreTech', 'DataFlow', 'CloudScale', 'OmniLink',
  'NextGen', 'PrimeCare', 'MedCore', 'BioSphere', 'HealthBridge', 'FinEdge', 'TrustGuard', 'SafeHarbor',
  'Hyperion', 'Titan', 'Vortex', 'Prism', 'Spectrum', 'Trident', 'Monarch', 'Sovereign',
  'Sterling', 'Beacon', 'Harborview', 'Oakridge', 'Cedarwood', 'Ironworks', 'Foundry', 'Venture'
];

const COMPANY_MODIFIERS = [
  'Global', 'Digital', 'Enterprise', 'Cloud', 'Health', 'Bio', 'Tech', 'Data',
  'Logistics', 'Financial', 'Industrial', 'Capital', 'Interactive', 'Precision', 'Smart', 'Integrated'
];

const COMPANY_TYPES = [
  'Corp', 'Systems', 'Labs', 'Analytics', 'Solutions', 'Technologies', 'Dynamics',
  'Industries', 'Ventures', 'Group', 'Holdings', 'Partners', 'Consulting', 'Services',
  'Networks', 'Innovations', 'Enterprises', 'Associates', 'Robotics', 'Automation'
];

const CORP_STREETS = [
  'Innovation Way', 'Commerce Boulevard', 'Enterprise Parkway', 'Technology Drive',
  'Corporate Plaza', 'Executive Center Drive', 'Business Park Road', 'Market Tower Plaza',
  'Medical Center Drive', 'Science Park Avenue', 'Financial District Way', 'Harbor Center Blvd',
  'Gateway Boulevard', 'Metro Center Parkway', 'Research Triangle Drive', 'Exchange Place',
  'Tower Plaza', 'Industrial Parkway', 'Discovery Drive', 'Venture Boulevard'
];

const CORP_UNITS = ['Suite', 'Floor', 'Building', 'Tower', 'Unit', 'Office'];

/**
 * Deterministically builds 2,500+ unique realistic company names.
 */
function buildCompanies(targetCount = 2500) {
  const rng = createSeedRng(512927);
  const seen = new Set(SEED_DICTIONARIES.company);
  const out = [];

  while (out.length < targetCount) {
    const root = COMPANY_ROOTS[Math.floor(rng() * COMPANY_ROOTS.length)];
    const type = COMPANY_TYPES[Math.floor(rng() * COMPANY_TYPES.length)];
    const useMod = rng() < 0.45;
    const mod = useMod ? ` ${COMPANY_MODIFIERS[Math.floor(rng() * COMPANY_MODIFIERS.length)]}` : '';
    const name = `${root}${mod} ${type}`;
    if (!seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}

/**
 * Deterministically builds 2,500+ unique realistic corporate / commercial addresses.
 */
function buildCompanyAddresses(targetCount = 2500) {
  const rng = createSeedRng(718293);
  const seen = new Set();
  const out = [];

  while (out.length < targetCount) {
    const num = 100 + Math.floor(rng() * 9800);
    const street = CORP_STREETS[Math.floor(rng() * CORP_STREETS.length)];
    const unitLabel = CORP_UNITS[Math.floor(rng() * CORP_UNITS.length)];
    const unitVal = unitLabel === 'Building' || unitLabel === 'Tower'
      ? String.fromCharCode(65 + Math.floor(rng() * 8))
      : unitLabel === 'Floor'
        ? String(1 + Math.floor(rng() * 35))
        : String(100 + Math.floor(rng() * 1900));
    const addr = `${num} ${street}, ${unitLabel} ${unitVal}`;
    if (!seen.has(addr)) {
      seen.add(addr);
      out.push(addr);
    }
  }
  return out;
}

const SEED_LOCATIONS = [
  // United States
  ['New York', 'NY', 'United States', 'US', 'USA', '100'],
  ['Los Angeles', 'CA', 'United States', 'US', 'USA', '900'],
  ['San Francisco', 'CA', 'United States', 'US', 'USA', '941'],
  ['San Diego', 'CA', 'United States', 'US', 'USA', '921'],
  ['San Jose', 'CA', 'United States', 'US', 'USA', '951'],
  ['Sacramento', 'CA', 'United States', 'US', 'USA', '958'],
  ['Austin', 'TX', 'United States', 'US', 'USA', '787'],
  ['Dallas', 'TX', 'United States', 'US', 'USA', '752'],
  ['Houston', 'TX', 'United States', 'US', 'USA', '770'],
  ['San Antonio', 'TX', 'United States', 'US', 'USA', '782'],
  ['Seattle', 'WA', 'United States', 'US', 'USA', '981'],
  ['Portland', 'OR', 'United States', 'US', 'USA', '972'],
  ['Chicago', 'IL', 'United States', 'US', 'USA', '606'],
  ['Boston', 'MA', 'United States', 'US', 'USA', '021'],
  ['Denver', 'CO', 'United States', 'US', 'USA', '802'],
  ['Atlanta', 'GA', 'United States', 'US', 'USA', '303'],
  ['Miami', 'FL', 'United States', 'US', 'USA', '331'],
  ['Orlando', 'FL', 'United States', 'US', 'USA', '328'],
  ['Tampa', 'FL', 'United States', 'US', 'USA', '336'],
  ['Jacksonville', 'FL', 'United States', 'US', 'USA', '322'],
  ['Phoenix', 'AZ', 'United States', 'US', 'USA', '850'],
  ['Tucson', 'AZ', 'United States', 'US', 'USA', '857'],
  ['Philadelphia', 'PA', 'United States', 'US', 'USA', '191'],
  ['Pittsburgh', 'PA', 'United States', 'US', 'USA', '152'],
  ['Charlotte', 'NC', 'United States', 'US', 'USA', '282'],
  ['Raleigh', 'NC', 'United States', 'US', 'USA', '276'],
  ['Nashville', 'TN', 'United States', 'US', 'USA', '372'],
  ['Minneapolis', 'MN', 'United States', 'US', 'USA', '554'],
  ['Detroit', 'MI', 'United States', 'US', 'USA', '482'],
  ['Columbus', 'OH', 'United States', 'US', 'USA', '432'],
  ['Cleveland', 'OH', 'United States', 'US', 'USA', '441'],
  ['Cincinnati', 'OH', 'United States', 'US', 'USA', '452'],
  ['Indianapolis', 'IN', 'United States', 'US', 'USA', '462'],
  ['Kansas City', 'MO', 'United States', 'US', 'USA', '641'],
  ['St. Louis', 'MO', 'United States', 'US', 'USA', '631'],
  ['Salt Lake City', 'UT', 'United States', 'US', 'USA', '841'],
  ['Las Vegas', 'NV', 'United States', 'US', 'USA', '891'],
  ['Baltimore', 'MD', 'United States', 'US', 'USA', '212'],
  ['Washington', 'DC', 'United States', 'US', 'USA', '200'],
  ['Richmond', 'VA', 'United States', 'US', 'USA', '232'],
  ['Newark', 'NJ', 'United States', 'US', 'USA', '071'],
  ['Jersey City', 'NJ', 'United States', 'US', 'USA', '073'],
  ['New Orleans', 'LA', 'United States', 'US', 'USA', '701'],
  ['Milwaukee', 'WI', 'United States', 'US', 'USA', '532'],
  ['Honolulu', 'HI', 'United States', 'US', 'USA', '968'],
  // Canada
  ['Toronto', 'ON', 'Canada', 'CA', 'CAN', 'M5V'],
  ['Ottawa', 'ON', 'Canada', 'CA', 'CAN', 'K1P'],
  ['Mississauga', 'ON', 'Canada', 'CA', 'CAN', 'L5B'],
  ['Vancouver', 'BC', 'Canada', 'CA', 'CAN', 'V6B'],
  ['Victoria', 'BC', 'Canada', 'CA', 'CAN', 'V8W'],
  ['Montreal', 'QC', 'Canada', 'CA', 'CAN', 'H2Y'],
  ['Quebec City', 'QC', 'Canada', 'CA', 'CAN', 'G1R'],
  ['Calgary', 'AB', 'Canada', 'CA', 'CAN', 'T2P'],
  ['Edmonton', 'AB', 'Canada', 'CA', 'CAN', 'T5J'],
  ['Winnipeg', 'MB', 'Canada', 'CA', 'CAN', 'R3C'],
  ['Halifax', 'NS', 'Canada', 'CA', 'CAN', 'B3J'],
  // United Kingdom & Ireland
  ['London', 'LDN', 'United Kingdom', 'GB', 'GBR', 'SW1'],
  ['Manchester', 'MAN', 'United Kingdom', 'GB', 'GBR', 'M1'],
  ['Birmingham', 'BIR', 'United Kingdom', 'GB', 'GBR', 'B1'],
  ['Edinburgh', 'EDH', 'United Kingdom', 'GB', 'GBR', 'EH1'],
  ['Glasgow', 'GLG', 'United Kingdom', 'GB', 'GBR', 'G1'],
  ['Bristol', 'BST', 'United Kingdom', 'GB', 'GBR', 'BS1'],
  ['Leeds', 'LDS', 'United Kingdom', 'GB', 'GBR', 'LS1'],
  ['Liverpool', 'LIV', 'United Kingdom', 'GB', 'GBR', 'L1'],
  ['Cambridge', 'CAM', 'United Kingdom', 'GB', 'GBR', 'CB1'],
  ['Oxford', 'OXF', 'United Kingdom', 'GB', 'GBR', 'OX1'],
  ['Cardiff', 'CRF', 'United Kingdom', 'GB', 'GBR', 'CF10'],
  ['Belfast', 'BFS', 'United Kingdom', 'GB', 'GBR', 'BT1'],
  ['Dublin', 'D', 'Ireland', 'IE', 'IRL', 'D02'],
  ['Cork', 'CO', 'Ireland', 'IE', 'IRL', 'T12'],
  ['Galway', 'G', 'Ireland', 'IE', 'IRL', 'H91'],
  // India
  ['Bengaluru', 'KA', 'India', 'IN', 'IND', '560'],
  ['Mysuru', 'KA', 'India', 'IN', 'IND', '570'],
  ['Mumbai', 'MH', 'India', 'IN', 'IND', '400'],
  ['Pune', 'MH', 'India', 'IN', 'IND', '411'],
  ['Nagpur', 'MH', 'India', 'IN', 'IND', '440'],
  ['Hyderabad', 'TS', 'India', 'IN', 'IND', '500'],
  ['Chennai', 'TN', 'India', 'IN', 'IND', '600'],
  ['Coimbatore', 'TN', 'India', 'IN', 'IND', '641'],
  ['New Delhi', 'DL', 'India', 'IN', 'IND', '110'],
  ['Gurugram', 'HR', 'India', 'IN', 'IND', '122'],
  ['Noida', 'UP', 'India', 'IN', 'IND', '201'],
  ['Lucknow', 'UP', 'India', 'IN', 'IND', '226'],
  ['Kolkata', 'WB', 'India', 'IN', 'IND', '700'],
  ['Ahmedabad', 'GJ', 'India', 'IN', 'IND', '380'],
  ['Surat', 'GJ', 'India', 'IN', 'IND', '395'],
  ['Jaipur', 'RJ', 'India', 'IN', 'IND', '302'],
  ['Kochi', 'KL', 'India', 'IN', 'IND', '682'],
  ['Thiruvananthapuram', 'KL', 'India', 'IN', 'IND', '695'],
  ['Chandigarh', 'CH', 'India', 'IN', 'IND', '160'],
  ['Indore', 'MP', 'India', 'IN', 'IND', '452'],
  // Europe
  ['Berlin', 'BE', 'Germany', 'DE', 'DEU', '101'],
  ['Munich', 'BY', 'Germany', 'DE', 'DEU', '803'],
  ['Frankfurt', 'HE', 'Germany', 'DE', 'DEU', '603'],
  ['Hamburg', 'HH', 'Germany', 'DE', 'DEU', '200'],
  ['Stuttgart', 'BW', 'Germany', 'DE', 'DEU', '701'],
  ['Cologne', 'NW', 'Germany', 'DE', 'DEU', '506'],
  ['Paris', 'IDF', 'France', 'FR', 'FRA', '750'],
  ['Lyon', 'ARA', 'France', 'FR', 'FRA', '690'],
  ['Marseille', 'PAC', 'France', 'FR', 'FRA', '130'],
  ['Toulouse', 'OCC', 'France', 'FR', 'FRA', '310'],
  ['Amsterdam', 'NH', 'Netherlands', 'NL', 'NLD', '101'],
  ['Rotterdam', 'ZH', 'Netherlands', 'NL', 'NLD', '301'],
  ['Utrecht', 'UT', 'Netherlands', 'NL', 'NLD', '351'],
  ['Eindhoven', 'NB', 'Netherlands', 'NL', 'NLD', '561'],
  ['Madrid', 'MD', 'Spain', 'ES', 'ESP', '280'],
  ['Barcelona', 'CT', 'Spain', 'ES', 'ESP', '080'],
  ['Valencia', 'VC', 'Spain', 'ES', 'ESP', '460'],
  ['Seville', 'AN', 'Spain', 'ES', 'ESP', '410'],
  ['Milan', 'MI', 'Italy', 'IT', 'ITA', '201'],
  ['Rome', 'RM', 'Italy', 'IT', 'ITA', '001'],
  ['Turin', 'TO', 'Italy', 'IT', 'ITA', '101'],
  ['Florence', 'FI', 'Italy', 'IT', 'ITA', '501'],
  ['Zurich', 'ZH', 'Switzerland', 'CH', 'CHE', '800'],
  ['Geneva', 'GE', 'Switzerland', 'CH', 'CHE', '120'],
  ['Basel', 'BS', 'Switzerland', 'CH', 'CHE', '400'],
  ['Stockholm', 'AB', 'Sweden', 'SE', 'SWE', '111'],
  ['Gothenburg', 'O', 'Sweden', 'SE', 'SWE', '411'],
  ['Oslo', 'OS', 'Norway', 'NO', 'NOR', '015'],
  ['Copenhagen', 'DK', 'Denmark', 'DK', 'DNK', '105'],
  ['Helsinki', 'FI', 'Finland', 'FI', 'FIN', '001'],
  ['Warsaw', 'MZ', 'Poland', 'PL', 'POL', '000'],
  ['Krakow', 'MA', 'Poland', 'PL', 'POL', '300'],
  ['Vienna', 'W', 'Austria', 'AT', 'AUT', '101'],
  ['Brussels', 'BRU', 'Belgium', 'BE', 'BEL', '100'],
  ['Antwerp', 'VAN', 'Belgium', 'BE', 'BEL', '200'],
  ['Lisbon', 'LI', 'Portugal', 'PT', 'PRT', '110'],
  ['Porto', 'PO', 'Portugal', 'PT', 'PRT', '400'],
  ['Prague', 'PR', 'Czech Republic', 'CZ', 'CZE', '110'],
  ['Athens', 'AT', 'Greece', 'GR', 'GRC', '105'],
  // Asia-Pacific & Middle East
  ['Tokyo', 'TYO', 'Japan', 'JP', 'JPN', '100'],
  ['Osaka', 'OSK', 'Japan', 'JP', 'JPN', '530'],
  ['Yokohama', 'KNG', 'Japan', 'JP', 'JPN', '220'],
  ['Kyoto', 'KYT', 'Japan', 'JP', 'JPN', '600'],
  ['Fukuoka', 'FKO', 'Japan', 'JP', 'JPN', '810'],
  ['Seoul', 'SL', 'South Korea', 'KR', 'KOR', '045'],
  ['Busan', 'BS', 'South Korea', 'KR', 'KOR', '480'],
  ['Singapore', 'SG', 'Singapore', 'SG', 'SGP', '018'],
  ['Sydney', 'NSW', 'Australia', 'AU', 'AUS', '200'],
  ['Melbourne', 'VIC', 'Australia', 'AU', 'AUS', '300'],
  ['Brisbane', 'QLD', 'Australia', 'AU', 'AUS', '400'],
  ['Perth', 'WA', 'Australia', 'AU', 'AUS', '600'],
  ['Adelaide', 'SA', 'Australia', 'AU', 'AUS', '500'],
  ['Auckland', 'AUK', 'New Zealand', 'NZ', 'NZL', '101'],
  ['Wellington', 'WGN', 'New Zealand', 'NZ', 'NZL', '601'],
  ['Dubai', 'DU', 'United Arab Emirates', 'AE', 'ARE', '000'],
  ['Abu Dhabi', 'AZ', 'United Arab Emirates', 'AE', 'ARE', '000'],
  ['Riyadh', 'RI', 'Saudi Arabia', 'SA', 'SAU', '115'],
  ['Kuala Lumpur', 'KL', 'Malaysia', 'MY', 'MYS', '500'],
  ['Bangkok', 'BK', 'Thailand', 'TH', 'THA', '101'],
  ['Jakarta', 'JK', 'Indonesia', 'ID', 'IDN', '101'],
  ['Manila', 'MN', 'Philippines', 'PH', 'PHL', '100'],
  ['Ho Chi Minh City', 'SG', 'Vietnam', 'VN', 'VNM', '700'],
  ['Tel Aviv', 'TA', 'Israel', 'IL', 'ISR', '610'],
  ['Istanbul', 'IS', 'Turkey', 'TR', 'TUR', '340'],
  // Latin America & Africa
  ['Sao Paulo', 'SP', 'Brazil', 'BR', 'BRA', '010'],
  ['Rio de Janeiro', 'RJ', 'Brazil', 'BR', 'BRA', '200'],
  ['Mexico City', 'CDMX', 'Mexico', 'MX', 'MEX', '010'],
  ['Monterrey', 'NL', 'Mexico', 'MX', 'MEX', '640'],
  ['Guadalajara', 'JA', 'Mexico', 'MX', 'MEX', '441'],
  ['Buenos Aires', 'BA', 'Argentina', 'AR', 'ARG', 'C10'],
  ['Bogota', 'DC', 'Colombia', 'CO', 'COL', '110'],
  ['Santiago', 'RM', 'Chile', 'CL', 'CHL', '832'],
  ['Cape Town', 'WC', 'South Africa', 'ZA', 'ZAF', '800'],
  ['Johannesburg', 'GP', 'South Africa', 'ZA', 'ZAF', '200']
];

export function resolveDictionaryDbPath(customPath = null) {
  const relOrAbs = customPath || config.generator.fakerDbPath || 'data/dictionaries.sqlite';
  return path.isAbsolute(relOrAbs) ? relOrAbs : path.resolve(config.projectRoot, relOrAbs);
}

/**
 * Creates the SQLite dictionary tables (with INTEGER PRIMARY KEY) and populates all seed data upfront.
 * Intended to be run upfront via `npm run seed` (or during VPS/Docker setup), not during request loads.
 */
export function seedDictionaryDb(dbPath = resolveDictionaryDbPath(), options = {}) {
  const forceReset = Boolean(options.reset);
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec(`
      CREATE TABLE IF NOT EXISTS dictionaries (
        id INTEGER PRIMARY KEY,
        category TEXT NOT NULL,
        domain TEXT NOT NULL DEFAULT 'general',
        value TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dict_cat ON dictionaries(category);

      CREATE TABLE IF NOT EXISTS locations (
        id INTEGER PRIMARY KEY,
        city TEXT NOT NULL,
        state TEXT NOT NULL,
        country TEXT NOT NULL,
        iso2 TEXT NOT NULL,
        iso3 TEXT NOT NULL,
        zip_prefix TEXT NOT NULL
      );
    `);

    const existingCount = db.prepare('SELECT COUNT(*) AS cnt FROM dictionaries').get().cnt;
    if (existingCount > 0 && !forceReset) {
      return { dbPath, seeded: false, dictionaryRows: existingCount };
    }

    db.exec('BEGIN;');
    if (forceReset) {
      db.exec('DELETE FROM dictionaries; DELETE FROM locations;');
    }

    const insertDict = db.prepare('INSERT INTO dictionaries (category, domain, value) VALUES (?, ?, ?)');
    let dictCount = 0;
    for (const [category, values] of Object.entries(SEED_DICTIONARIES)) {
      const domain = ['diagnosis', 'procedure', 'allergy', 'medication', 'blood_type', 'insurance_provider', 'specialization'].includes(category)
        ? 'healthcare'
        : 'general';
      for (const val of values) {
        insertDict.run(category, domain, val);
        dictCount++;
      }
    }

    // Seed 10,500+ unique full names and 10,500+ unique realistic addresses upfront
    const fullNames = buildFullNames(10500);
    for (const name of fullNames) {
      insertDict.run('full_name', 'general', name);
      dictCount++;
    }

    const addresses = buildAddresses(10500);
    for (const addr of addresses) {
      insertDict.run('address', 'general', addr);
      dictCount++;
    }

    // Seed 2,500+ additional company names and 2,500+ corporate addresses upfront
    const companies = buildCompanies(2500);
    for (const comp of companies) {
      insertDict.run('company', 'business', comp);
      dictCount++;
    }

    const companyAddresses = buildCompanyAddresses(2500);
    for (const cAddr of companyAddresses) {
      insertDict.run('company_address', 'business', cAddr);
      dictCount++;
    }

    const insertLoc = db.prepare(
      'INSERT INTO locations (city, state, country, iso2, iso3, zip_prefix) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const loc of SEED_LOCATIONS) {
      insertLoc.run(...loc);
    }
    db.exec('COMMIT;');
    return {
      dbPath,
      seeded: true,
      dictionaryRows: dictCount,
      fullNameRows: fullNames.length,
      addressRows: addresses.length,
      companyRows: companies.length + SEED_DICTIONARIES.company.length,
      companyAddressRows: companyAddresses.length,
      industryRows: SEED_DICTIONARIES.industry.length,
      locationRows: SEED_LOCATIONS.length
    };
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw err;
  } finally {
    db.close();
  }
}

export function ensureDictionaryDb(dbPath = resolveDictionaryDbPath()) {
  if (!fs.existsSync(dbPath)) {
    seedDictionaryDb(dbPath);
  }
  return dbPath;
}

/**
 * Lazy-loading dictionary cache backed by SQLite INTEGER PRIMARY KEY sampling.
 * - Only queries categories actually needed by the current schema.
 * - Uses INTEGER PRIMARY KEY (id) bounds for O(1) random sampling when a category exceeds hotPoolSize.
 */
class LazyDictionaryCache {
  constructor() {
    this.cache = new Map(); // cacheKey (`${dbPath}:${category}`) -> Array
    this.maxCachedCategories = 64;
  }

  _touch(key, value) {
    if (this.cache.has(key)) this.cache.delete(key);
    this.cache.set(key, value);
    if (this.cache.size > this.maxCachedCategories) {
      const oldestKey = this.cache.keys().next().value;
      this.cache.delete(oldestKey);
    }
  }

  loadCategories(categories, options = {}) {
    const dbPath = resolveDictionaryDbPath(options.dbPath);
    if (!fs.existsSync(dbPath)) {
      // If DB wasn't seeded upfront yet, return empty so faker falls back gracefully without blocking
      return {};
    }
    const hotPoolSize = Math.max(50, Number(options.hotPoolSize) || config.generator.fakerHotPoolSize || 5000);
    const result = {};
    const missing = [];

    for (const cat of categories) {
      const key = `${dbPath}:${cat}`;
      if (this.cache.has(key)) {
        const val = this.cache.get(key);
        this._touch(key, val);
        result[cat] = val;
      } else {
        missing.push(cat);
      }
    }

    if (missing.length === 0) return result;

    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      for (const cat of missing) {
        let rows;
        if (cat === 'locations') {
          rows = this._sampleByIntegerPk(
            db,
            'SELECT MIN(id) AS minId, MAX(id) AS maxId, COUNT(*) AS cnt FROM locations',
            'SELECT city, state, country, iso2, iso3, zip_prefix FROM locations WHERE id >= ? ORDER BY id LIMIT ?',
            'SELECT city, state, country, iso2, iso3, zip_prefix FROM locations ORDER BY id LIMIT ?',
            [],
            hotPoolSize
          );
        } else {
          rows = this._sampleByIntegerPk(
            db,
            'SELECT MIN(id) AS minId, MAX(id) AS maxId, COUNT(*) AS cnt FROM dictionaries WHERE category = ?',
            'SELECT value FROM dictionaries WHERE category = ? AND id >= ? ORDER BY id LIMIT ?',
            'SELECT value FROM dictionaries WHERE category = ? ORDER BY id LIMIT ?',
            [cat],
            hotPoolSize
          ).map(r => r.value);
        }

        const key = `${dbPath}:${cat}`;
        this._touch(key, rows);
        result[cat] = rows;
      }
    } finally {
      db.close();
    }

    return result;
  }

  /**
   * Samples up to `hotPoolSize` rows using INTEGER PRIMARY KEY (id) range queries
   * instead of O(N log N) ORDER BY RANDOM().
   */
  _sampleByIntegerPk(db, statsSql, rangeSql, fullSql, params, hotPoolSize) {
    const stats = db.prepare(statsSql).get(...params);
    if (!stats || !stats.cnt) return [];

    if (stats.cnt <= hotPoolSize) {
      return db.prepare(fullSql).all(...params, hotPoolSize);
    }

    // Pick a random starting INTEGER PRIMARY KEY between minId and maxId
    const span = Math.max(1, stats.maxId - stats.minId);
    const startId = stats.minId + Math.floor(Math.random() * Math.max(1, span - hotPoolSize));
    const batch = db.prepare(rangeSql).all(...params, startId, hotPoolSize);

    if (batch.length < hotPoolSize) {
      const remaining = hotPoolSize - batch.length;
      const head = db.prepare(fullSql).all(...params, remaining);
      return batch.concat(head);
    }
    return batch;
  }

  clear() {
    this.cache.clear();
  }

  getLoadedCategoryKeys() {
    return Array.from(this.cache.keys());
  }
}

export const dictionaryCache = new LazyDictionaryCache();

const BUILTIN_SEMANTIC_REGEX = /email|e_mail|first_?name|fname|given_?name|last_?name|lname|surname|family_?name|user_?name|login|handle|full_?name|customer_?name|employee_?name|patient_?name|doctor_?name|relative_?name|author|contact|phone|mobile|tel|fax|company_?addr|office_?addr|business_?addr|corp_?addr|hq_?addr|clinic_?addr|work_?addr|street|address|addr|city|town|state|province|region|country|zip|postal|currency|industry|sector|vertical|business_?type|company|org|vendor|supplier|brand|employer|business_?name|clinic_?name|dept|department|job|role|position|diagnosis|procedure|treatment|allerg|medicat|prescription|blood_?type|insurance_?provider|specializ|designation|sku|code|ref|account_?num|invoice|order_?num|category|type|tier|plan|status|url|website|link|avatar|image|desc|bio|note|comment|summary|body|message|product|item|title|name|password|hash|token/;

export function getExistingAiCategories(options = {}) {
  const dbPath = resolveDictionaryDbPath(options.dbPath);
  if (!fs.existsSync(dbPath)) return new Set();
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const rows = db.prepare("SELECT DISTINCT category FROM dictionaries WHERE domain = 'ai'").all();
    return new Set(rows.map(r => r.category.toLowerCase()));
  } finally {
    db.close();
  }
}

/**
 * Finds string columns that have no built-in semantic generator and no enum/CHECK constraint,
 * separating those already cached in SQLite (`domain = 'ai'`) from those that still need Gemini.
 */
export function detectUnmatchedStringColumns(tables, options = {}) {
  const cachedSet = getExistingAiCategories(options);
  const unmatchedMap = new Map();
  const alreadyCached = new Set();

  for (const t of tables) {
    for (const col of t.columns || []) {
      if (col.category !== 'string') continue;
      if (col.isPrimaryKey || col.foreignKey) continue;
      if (Array.isArray(col.enumValues) && col.enumValues.length > 0) continue;

      const cLower = col.name.toLowerCase();
      if (BUILTIN_SEMANTIC_REGEX.test(cLower)) continue;

      if (cachedSet.has(cLower)) {
        alreadyCached.add(col.name);
      } else if (!unmatchedMap.has(cLower)) {
        unmatchedMap.set(cLower, {
          key: cLower,
          columnName: col.name,
          tableName: t.name,
          maxLength: col.length || 100
        });
      }
    }
  }

  return {
    unmatched: Array.from(unmatchedMap.values()),
    alreadyCached: Array.from(alreadyCached)
  };
}

/**
 * Persists Gemini-generated value pools into `data/dictionaries.sqlite` (`domain = 'ai'`)
 * and updates the in-memory lazy cache immediately so future runs cost $0.
 */
export function saveAiCategoryValues(categoryMap, options = {}) {
  const dbPath = ensureDictionaryDb(options.dbPath ? resolveDictionaryDbPath(options.dbPath) : undefined);
  const db = new DatabaseSync(dbPath);
  const savedSummary = {};

  try {
    db.exec('BEGIN;');
    const delStmt = db.prepare("DELETE FROM dictionaries WHERE category = ? AND domain = 'ai'");
    const insStmt = db.prepare("INSERT INTO dictionaries (category, domain, value) VALUES (?, 'ai', ?)");

    for (const [rawKey, rawValues] of Object.entries(categoryMap || {})) {
      const catKey = String(rawKey).trim().toLowerCase();
      if (!catKey || !Array.isArray(rawValues)) continue;
      const cleanValues = [...new Set(
        rawValues
          .map(v => String(v ?? '').trim())
          .filter(v => v.length > 0)
      )];
      if (cleanValues.length === 0) continue;

      delStmt.run(catKey);
      for (const val of cleanValues) {
        insStmt.run(catKey, val);
      }
      savedSummary[catKey] = cleanValues.length;
    }
    db.exec('COMMIT;');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw err;
  } finally {
    db.close();
  }

  // Refresh in-memory cache for newly saved categories
  for (const [rawKey, rawValues] of Object.entries(categoryMap || {})) {
    const catKey = String(rawKey).trim().toLowerCase();
    if (savedSummary[catKey]) {
      dictionaryCache.cache.delete(`${dbPath}:${catKey}`);
    }
  }

  return savedSummary;
}

/**
 * Inspects parsed tables and detects only the dictionary categories needed for generation,
 * including any previously AI-cached column categories in SQLite.
 */
export function detectNeededCategories(tables, options = {}) {
  const needed = new Set();
  const aiCached = getExistingAiCategories(options);

  for (const t of tables) {
    for (const col of t.columns || []) {
      if (col.category !== 'string') continue;
      const c = col.name.toLowerCase();

      if (/email|e_mail/.test(c)) { needed.add('first_name'); needed.add('last_name'); needed.add('domain'); }
      else if (/first_?name|fname|given_?name/.test(c)) { needed.add('first_name'); }
      else if (/last_?name|lname|surname|family_?name/.test(c)) { needed.add('last_name'); }
      else if (/user_?name|login|handle/.test(c)) { needed.add('first_name'); needed.add('last_name'); }
      else if (/full_?name|customer_?name|employee_?name|patient_?name|doctor_?name|relative_?name|author|contact/.test(c)) {
        needed.add('full_name');
      }
      else if (/company_?addr|office_?addr|business_?addr|corp_?addr|hq_?addr|clinic_?addr|work_?addr/.test(c)) {
        needed.add('company_address');
      }
      else if (/street|address|addr/.test(c)) { needed.add('address'); }
      else if (/city|town|state|province|region|country|zip|postal/.test(c)) { needed.add('locations'); }
      else if (/currency/.test(c)) { needed.add('currency'); }
      else if (/industry|sector|vertical|business_?type/.test(c)) { needed.add('industry'); }
      else if (/company|org|vendor|supplier|brand|employer|business_?name|clinic_?name/.test(c)) { needed.add('company'); }
      else if (/dept|department/.test(c)) { needed.add('department'); }
      else if (/job|role|position/.test(c)) { needed.add('job_title'); }
      else if (/diagnosis/.test(c)) { needed.add('diagnosis'); }
      else if (/procedure|treatment/.test(c)) { needed.add('procedure'); }
      else if (/allerg/.test(c)) { needed.add('allergy'); }
      else if (/medicat|prescription/.test(c)) { needed.add('medication'); }
      else if (/blood_?type/.test(c)) { needed.add('blood_type'); }
      else if (/insurance_?provider/.test(c)) { needed.add('insurance_provider'); }
      else if (/specializ|designation/.test(c)) { needed.add('specialization'); }
      else if (/category|type|tier|plan/.test(c)) { needed.add('category'); }
      else if (/status/.test(c)) { needed.add('status'); }
      else if (/url|website|link|avatar|image/.test(c)) { needed.add('domain'); }
      else if (/desc|bio|note|comment|summary|body|message/.test(c)) { needed.add('lorem_phrase'); }
      else if (/product|item|title|name/.test(c)) { needed.add('product_adj'); needed.add('product_noun'); }
      else if (aiCached.has(c)) { needed.add(c); }
    }
  }

  return Array.from(needed);
}

export function loadDictionariesForTables(tables, options = {}) {
  const needed = detectNeededCategories(tables, options);
  if (needed.length === 0) return {};
  return dictionaryCache.loadCategories(needed, options);
}
