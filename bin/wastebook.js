#!/usr/bin/env node
import { main } from "../vendor/loose-ends/src/index.js";
import { profile } from "../src/profile.js";

process.exitCode = await main(profile, process.argv.slice(2));
