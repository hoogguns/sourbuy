/**
 * Initial same-day service area: Logan -> Provo corridor plus Tooele.
 * Source: build-team knowledge of Utah ZIP-to-city assignments. Seeded with
 * source = "INITIAL_SEED_UNVERIFIED" so the admin can confirm against USPS
 * before turning on bookings. Pricing eligibility shows, but bookingOpen=false
 * until schedules and capacity are configured.
 */
export interface TerritorySeed {
  slug: string;
  name: string;
  zips: [zip: string, city: string][];
}

export const TERRITORIES: TerritorySeed[] = [
  {
    slug: "cache-valley",
    name: "Cache Valley & Box Elder",
    zips: [
      ["84321", "Logan"], ["84322", "Logan (USU)"], ["84341", "North Logan"],
      ["84332", "Providence"], ["84335", "Smithfield"], ["84302", "Brigham City"],
    ],
  },
  {
    slug: "weber-davis",
    name: "Weber & Davis Counties",
    zips: [
      ["84401", "Ogden"], ["84403", "Ogden"], ["84404", "Ogden"], ["84405", "Ogden"],
      ["84414", "North Ogden"], ["84067", "Roy"], ["84015", "Clearfield"], ["84075", "Syracuse"],
      ["84040", "Layton"], ["84041", "Layton"], ["84037", "Kaysville"], ["84025", "Farmington"],
      ["84014", "Centerville"], ["84010", "Bountiful"], ["84087", "Woods Cross"], ["84054", "North Salt Lake"],
    ],
  },
  {
    slug: "salt-lake",
    name: "Salt Lake County",
    zips: [
      ["84101", "Salt Lake City"], ["84102", "Salt Lake City"], ["84103", "Salt Lake City"],
      ["84104", "Salt Lake City"], ["84105", "Salt Lake City"], ["84106", "Salt Lake City"],
      ["84108", "Salt Lake City"], ["84109", "Salt Lake City"], ["84111", "Salt Lake City"],
      ["84115", "South Salt Lake"], ["84116", "Salt Lake City"], ["84117", "Holladay"],
      ["84107", "Murray"], ["84123", "Murray"], ["84119", "West Valley City"], ["84120", "West Valley City"],
      ["84128", "West Valley City"], ["84118", "Kearns"], ["84129", "Taylorsville"],
      ["84121", "Cottonwood Heights"], ["84047", "Midvale"], ["84070", "Sandy"], ["84092", "Sandy"],
      ["84093", "Sandy"], ["84094", "Sandy"], ["84084", "West Jordan"], ["84088", "West Jordan"],
      ["84095", "South Jordan"], ["84065", "Riverton"], ["84096", "Herriman"], ["84020", "Draper"],
    ],
  },
  {
    slug: "utah-county",
    name: "Utah County",
    zips: [
      ["84043", "Lehi"], ["84045", "Saratoga Springs"], ["84005", "Eagle Mountain"],
      ["84003", "American Fork"], ["84004", "Alpine"], ["84062", "Pleasant Grove"], ["84042", "Lindon"],
      ["84057", "Orem"], ["84058", "Orem"], ["84097", "Orem"], ["84059", "Vineyard"],
      ["84601", "Provo"], ["84602", "Provo (BYU)"], ["84604", "Provo"], ["84606", "Provo"],
    ],
  },
  {
    slug: "tooele",
    name: "Tooele Valley",
    zips: [["84074", "Tooele"], ["84029", "Grantsville"]],
  },
];

/** Drop-off / meet points. Addresses stay unpublished until verified and approved. */
export const MEET_POINTS = [
  { territory: "weber-davis", city: "Ogden" },
  { territory: "salt-lake", city: "Salt Lake City" },
  { territory: "tooele", city: "Tooele" },
];
