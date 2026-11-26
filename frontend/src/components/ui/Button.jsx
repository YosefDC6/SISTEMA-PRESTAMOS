import './Button.css';

const variants = { primary: 'btn-primary', secondary: 'btn-secondary', ghost: 'btn-ghost', danger: 'btn-danger', success: 'btn-success', outline: 'btn-secondary' };
const sizes = { sm: 'btn-sm', md: '', lg: 'btn-lg' };

export default function Button({ children, variant = 'primary', size = 'md', loading, icon, className = '', ...props }) {
  return (
    <button
      className={`btn ${variants[variant] || ''} ${sizes[size]} ${className}`}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <span className="spinner" style={{ width: 16, height: 16 }} /> : icon}
      {children}
    </button>
  );
}
