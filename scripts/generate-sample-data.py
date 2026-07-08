#!/usr/bin/env python3
"""Generates sample-data/*.csv per the Test Plan tab spec. Run once; commit
the output. Not part of the shipped app (dev tooling only)."""
import csv
import datetime
import random
from pathlib import Path

random.seed(42)
OUT = Path(__file__).resolve().parent.parent / "sample-data"
OUT.mkdir(exist_ok=True)


def write_csv(name, header, rows):
    path = OUT / name
    with path.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
    print(f"wrote {path} ({len(rows)} rows)")


# --- clean-sales.csv --------------------------------------------------------
# 500 rows, order_date (ISO), location (3), product (8), channel (2),
# units (int), revenue ($ formatted, some with commas). Zero warnings.
locations = ["Downtown", "Uptown", "Suburb"]
products = [f"Product {c}" for c in "ABCDEFGH"]
channels = ["Online", "In-store"]

rows = []
start = datetime.date(2024, 1, 1)
for i in range(500):
    d = start + datetime.timedelta(days=i % 365)
    units = random.randint(1, 60)
    revenue = round(random.uniform(15, 4200), 2)
    revenue_str = f"${revenue:,.2f}"
    rows.append([
        d.isoformat(),
        random.choice(locations),
        random.choice(products),
        random.choice(channels),
        units,
        revenue_str,
    ])
write_csv("clean-sales.csv", ["order_date", "location", "product", "channel", "units", "revenue"], rows)


# --- cursed-dates.csv --------------------------------------------------------
# fully_ambiguous_date: every value has both parts <=12 (never disambiguates).
# disambiguating_date: mostly ambiguous, but one value has a part >12.
# order_date: Excel serial numbers (header hints "date"/"order").
fully_ambiguous = ["03/04/2024", "01/02/2024", "05/06/2024", "07/08/2024",
                   "02/03/2024", "11/12/2024", "04/05/2024", "09/10/2024",
                   "06/07/2024", "08/01/2024"]
disambiguating = ["03/04/2024", "01/02/2024", "25/12/2024", "05/06/2024",
                   "02/03/2024", "07/08/2024", "04/05/2024", "09/10/2024",
                   "06/07/2024", "08/01/2024"]
excel_serials = list(range(45292, 45302))  # 2024-01-01 .. 2024-01-10

rows = []
for i in range(10):
    rows.append([fully_ambiguous[i], disambiguating[i], excel_serials[i]])
write_csv("cursed-dates.csv", ["fully_ambiguous_date", "disambiguating_date", "order_date"], rows)


# --- messy.csv --------------------------------------------------------------
# Missing tokens across columns; "(500)" negative; percentages; duplicate
# header ("amount" twice); high-cardinality email column; whitespace-padded
# values. 30 rows so the fully-unique email column actually crosses the
# identifier threshold (unique > max(20, 5% of row count)).
first_names = ["Alex", "Jordan", "Sam", "Priya", "Chris", "Morgan", "Taylor",
               "Jamie", "Drew", "Casey"]
last_names = ["Kim", "Lee", "Rivera", "Patel", "Nolan", "Blake", "Reed", "Fox"]
missing_tokens = ["", "NA", "N/A", "na", "null", "NULL", "None", "-", "--", "#N/A"]

rows = []
for i in range(30):
    name = f"{random.choice(first_names)} {random.choice(last_names)}"
    if i == 2:
        name = f"  {name}  "  # whitespace-padded, per spec edge case
    email = f"user{i}@example.com"
    amount = random.choice(["1,200", "(500)", "980", "2,450", "615", "3,020", "45"])
    if i % 6 == 1:
        amount = random.choice(missing_tokens)
    amount2 = str(random.randint(20, 400))
    if i % 7 == 2:
        amount2 = random.choice(missing_tokens)
    discount = f"{random.randint(0, 25)}%"
    if i % 8 == 3:
        discount = random.choice(missing_tokens)
    status = random.choice(["active", "inactive"])
    if i == 4:
        status = " active "  # whitespace-padded
    rows.append([name, email, amount, amount2, discount, status])
write_csv("messy.csv", ["name", "email", "amount", "amount", "discount_pct", "status"], rows)


# --- tiny.csv -----------------------------------------------------------------
# 8 rows, 2 groups of 4.
rows = [
    ["A", 12], ["A", 15], ["A", 11], ["A", 14],
    ["B", 22], ["B", 25], ["B", 19], ["B", 24],
]
write_csv("tiny.csv", ["group", "value"], rows)
