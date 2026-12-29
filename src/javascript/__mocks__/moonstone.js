// Minimal @jahia/moonstone mock for unit tests.
// Renders plain DOM stand-ins so component logic can be asserted without the
// real (ESM-heavy, style-dependent) component library.
import React from 'react';

export const Button = ({label, onClick, isDisabled, id, className}) =>
    React.createElement('button', {type: 'button', id, className, disabled: isDisabled, onClick}, label);

export const Header = ({title, mainActions}) =>
    React.createElement('header', null, React.createElement('h1', null, title), mainActions);

export const LayoutContent = ({header, children, className}) =>
    React.createElement('div', {className}, header, children);

export const Paper = ({children, className}) =>
    React.createElement('section', {className}, children);

export const Loader = () => React.createElement('div', {'data-testid': 'loader'});

export const Typography = ({children, className}) =>
    React.createElement('span', {className}, children);
