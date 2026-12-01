'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {toGreek}=require('../src/core/reply-language.cjs');

test('common local results are given in Greek, names kept',()=>{
  assert.equal(toGreek('Volume is at 40%.'),'Η ένταση είναι στο 40%.');
  assert.equal(toGreek('Volume is at 100%. It was already at the maximum.'),'Η ένταση είναι στο 100%. Ήταν ήδη στο μέγιστο.');
  assert.equal(toGreek('Opened Spotify. Windows confirmed its window.'),'Άνοιξα το Spotify. Τα Windows επιβεβαίωσαν το παράθυρό του.');
  assert.equal(toGreek('Timer set for 1 h 30 min.'),'Το χρονόμετρο ξεκίνησε για 1 ώρα 30 λεπτά.');
  assert.equal(toGreek('Timer set for 1 min.'),'Το χρονόμετρο ξεκίνησε για 1 λεπτό.');
  assert.equal(toGreek('Reminder set for 10 min. πάρω το φάρμακο (20:00)'),'Η υπενθύμιση ορίστηκε σε 10 λεπτά: πάρω το φάρμακο (20:00)');
  assert.equal(toGreek('Added 5 minutes to your timer. 9 min left.'),'Πρόσθεσα 5 λεπτά στο χρονόμετρο. Απομένουν 9 λεπτά.');
  assert.equal(toGreek('Battery is at 80% and charging.'),'Η μπαταρία είναι στο 80% και φορτίζει.');
});

test('unknown or partly known replies stay entirely English; lists are left alone',()=>{
  assert.equal(toGreek('Something unknown happened.'),'Something unknown happened.');
  assert.equal(toGreek('Volume is at 40%. Something else happened.'),'Volume is at 40%. Something else happened.');
  assert.equal(toGreek('Open apps:\n1. Spotify'),'Open apps:\n1. Spotify');
  assert.equal(toGreek(''),'');assert.equal(toGreek(null),null);
});
