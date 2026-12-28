#!/bin/sh
# Per door: share of scripted runs that board, mean seconds fighting at the door, longest stall.
for w in 0 13 17 21 25; do
  for s in 0 1; do
    BALANCE_WAIT=$w BALANCE_SHOVE=$s npx vitest run --config vitest.balance.config.ts --disable-console-intercept 2>&1 | grep '^start' &
  done
done
wait
