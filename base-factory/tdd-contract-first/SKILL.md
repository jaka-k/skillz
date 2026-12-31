---
name: tdd-contract-first
description: Build or fix test-first. Decide the contract, watch the test fail, then implement.
---

# TDD, contract first

## Contract

- Think about the boundaries first. Decide the contract before any test or code.
- Start from the existing contracts. Change or extend one before adding a new one.
- Write the contract as types. Stub the implementation so the test compiles.

## Test

- Test only through the contract.
- Red: run the test on the unchanged code. It fails for the reason the contract predicts, not a compile error.
- Expected values come from an independent source: a known value, a worked example, the spec.
- Change a test only when the intended behaviour changed.

## Build

- **One slice at a time:** one test, red, the smallest change to green, then the next test.
- Run red and green separately.
