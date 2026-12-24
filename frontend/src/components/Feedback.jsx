import { Component } from 'react';
import { AlertCircle } from 'lucide-react';

export function Notice({ children, error = false }) {
    if (!children) return null;
    return (
        <div role={error ? 'alert' : 'status'} className={`notice ${error ? 'notice-error' : ''}`}>
            <AlertCircle size={17} aria-hidden="true" />
            <span>{children}</span>
        </div>
    );
}

export function Empty({ title, description }) {
    return (
        <div className="empty">
            <h3>{title}</h3>
            <p>{description}</p>
        </div>
    );
}

export class PanelBoundary extends Component {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidUpdate(previous) {
        if (this.state.failed && previous.snapshot !== this.props.snapshot) {
            this.setState({ failed: false });
        }
    }

    render() {
        if (this.state.failed) {
            return (
                <Notice error>
                    {this.props.message ?? 'This page could not be shown. Use Refresh to load your account again.'}
                </Notice>
            );
        }
        return this.props.children;
    }
}
