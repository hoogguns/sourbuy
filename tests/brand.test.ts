import { test } from "node:test";
import assert from "node:assert/strict";
import { brandName, matchModels } from "../lib/search";

test("brand names come from the maker, never assumed to be Apple", () => {
  assert.equal(brandName("apple"), "Apple");
  assert.equal(brandName("samsung"), "Samsung");
  assert.equal(brandName(undefined), "Apple", "older catalog rows without a maker are iPhones");
  assert.equal(brandName("google"), "Google", "a maker we haven't named yet still shows its own name");
});

test("search: Galaxy phones are found by maker or model, and labelled Samsung", () => {
  const catalog = [
    { slug: "iphone-16-pro", name: "iPhone 16 Pro", manufacturer: "apple", storage: [128] },
    { slug: "galaxy-s24", name: "Galaxy S24", manufacturer: "samsung", storage: [128] },
  ];
  for (const q of ["samsung s24", "galaxy s24", "s24"]) {
    const [hit] = matchModels(catalog, q);
    assert.equal(hit?.slug, "galaxy-s24", q);
    assert.equal(`${brandName(hit.manufacturer)} ${hit.name}`, "Samsung Galaxy S24", q);
  }
});
